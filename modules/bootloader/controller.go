package main

import (
	"maps"
	"slices"
	"strconv"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/bootloader/loader"
)

type choice struct {
	role     kernel.Contract
	artifact string
}

type plan struct {
	profile string
	policy  string
	roles   []kernel.Contract
	choices []choice
	seeds   [][]byte
}

type controller struct {
	profile     profile
	policy      policy
	kernel      kernel.Kernel
	loader      *loader.Loader
	epoch       string
	desktop     kernel.Contract
	supervisor  kernel.Contract
	journal     kernel.Contract
	faults      []string
	started     []string
	quarantined bool
	attempts    uint64
	missed      uint64
}

func (boot *controller) configure(given settings) kernel.Failure {
	declared, failure := parseProfile(given.profile)
	if failure.Failed {
		return failure
	}
	decided, failure := parsePolicy(given.policy)
	if failure.Failed {
		return failure
	}
	catalog, failure := parseCatalog(given.catalog, given.bundles)
	if failure.Failed {
		return failure
	}
	boot.profile, boot.policy = declared, decided
	boot.loader = loader.New(declared.id, catalog, declared.maxArtifact)
	return kernel.Failure{}
}

func (boot *controller) validate(requested plan, platform kernel.Platform) kernel.Failure {
	probed, failure := platform.Probe()
	if failure.Failed {
		return failure
	}
	for facility := range boot.policy.facilities {
		if !slices.Contains(probed.Facilities, facility.Service) {
			return kernel.Rejected(kernel.Unsupported)
		}
	}
	bounds, capacity := probed.Bounds, boot.profile.capacity
	if requested.profile != boot.profile.id || !slices.Contains(probed.Profiles, requested.profile) ||
		bounds.TicksPerSecond != boot.profile.ticksPerSecond || bounds.InterruptTicks > capacity.Budget ||
		bounds.TransitionTicks > boot.profile.transitionTicks || bounds.MaxPayloadBytes < capacity.MaxPayloadBytes ||
		bounds.Limits.MemoryBytes < capacity.Limits.MemoryBytes || bounds.Limits.Threads < capacity.Limits.Threads ||
		bounds.Limits.OutstandingCalls < capacity.Limits.OutstandingCalls {
		return kernel.Rejected(kernel.Unsupported)
	}
	if requested.policy != boot.policy.id {
		return kernel.Rejected(kernel.Invalid)
	}
	roles := map[kernel.Contract]bool{}
	for _, chosen := range requested.choices {
		roles[chosen.role] = true
	}
	if len(roles) != len(requested.choices) {
		return kernel.Rejected(kernel.Conflict)
	}
	return kernel.Failure{}
}

func (boot *controller) start(given settings, requested plan, platform kernel.Platform) (string, kernel.Failure) {
	if boot.epoch != "" {
		return "", kernel.Rejected(kernel.Conflict)
	}
	if boot.quarantined {
		return "", kernel.Rejected(kernel.Denied)
	}
	if failure := boot.configure(given); failure.Failed {
		return "", failure
	}
	if failure := boot.validate(requested, platform); failure.Failed {
		return "", failure
	}
	boot.attempts++
	now, failure := platform.Now()
	if failure.Failed {
		return "", failure
	}
	epoch := "epoch-" + strconv.FormatUint(now, 10) + "-" + strconv.FormatUint(boot.attempts, 10)
	if failure := boot.kernel.Initialize(kernel.Controller, epoch, requested.policy, boot.profile.capacity); failure.Failed {
		return "", failure
	}
	boot.epoch = epoch
	boot.desktop, boot.supervisor, boot.journal = role(requested, displayManager), role(requested, supervisorRole), role(requested, journalRole)
	boot.loader.Approved = maps.Clone(boot.policy.approved)
	boot.loader.Facilities = maps.Clone(boot.policy.facilities)
	failure = boot.bringUp(requested, platform)
	if !failure.Failed {
		failure = boot.openDesktop(platform)
	}
	if failure.Failed {
		boot.unwind(platform)
		return "", failure
	}
	if boot.observe("boot", "epoch "+epoch+" operational", platform).Failed {
		boot.missed++
	}
	return epoch, kernel.Failure{}
}

func (boot *controller) bringUp(requested plan, platform kernel.Platform) kernel.Failure {
	for _, seed := range requested.seeds {
		if _, failure := boot.loader.Load(seed); failure.Failed {
			return failure
		}
	}
	for _, chosen := range requested.choices {
		stage, staged := boot.loader.Staged[chosen.artifact]
		if !staged || !slices.Contains(stage.Manifest.Exports, chosen.role) {
			return kernel.Rejected(kernel.Invalid)
		}
		boot.loader.Choices[chosen.role] = chosen.artifact
	}
	for _, required := range requested.roles {
		epoch, failure := boot.kernel.Epoch()
		if failure.Failed {
			return failure
		}
		instance, failure := boot.loader.Require(required, epoch, platform)
		if failure.Failed {
			return failure
		}
		boot.started = append(boot.started, instance)
	}
	now, failure := platform.Now()
	if failure.Failed {
		return failure
	}
	deadline := kernel.Saturating(now, boot.profile.transitionTicks)
	for !boot.ready() {
		now, failure := platform.Now()
		if failure.Failed {
			return failure
		}
		if now >= deadline {
			return kernel.Rejected(kernel.Timeout)
		}
		if _, failure := boot.run(boot.profile.capacity.Budget, platform); failure.Failed {
			return failure
		}
	}
	return kernel.Failure{}
}

func (boot *controller) ready() bool {
	epoch, failure := boot.kernel.Epoch()
	return !failure.Failed && !slices.ContainsFunc(boot.started, func(instance string) bool { return !boot.loader.Ready(instance, epoch) })
}
