package main

import (
	"maps"
	"slices"
	"strconv"

	"topsinoty.com/modules/bootloader/loader"
	"topsinoty.com/modules/contracts/values"
)

type choice struct {
	role     values.Contract
	artifact string
}

type plan struct {
	profile string
	policy  string
	roles   []values.Contract
	choices []choice
	seeds   [][]byte
}

type controller struct {
	profile     profile
	policy      policy
	loader      *loader.Loader
	epoch       string
	desktop     values.Contract
	supervisor  values.Contract
	journal     values.Contract
	faults      []string
	finished    []loader.Launched
	started     []string
	quarantined bool
	attempts    uint64
	missed      uint64
}

func (boot *controller) configure(given settings) values.Failure {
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
	return values.Failure{}
}

func (boot *controller) validate(requested plan, system System) values.Failure {
	probed, failure := system.Probe()
	if failure.Failed {
		return failure
	}
	for facility := range boot.policy.facilities {
		if !slices.Contains(probed.Facilities, facility.Service) {
			return values.Rejected(values.Unsupported)
		}
	}
	bounds, capacity := probed.Bounds, boot.profile.capacity
	if requested.profile != boot.profile.id || !slices.Contains(probed.Profiles, requested.profile) ||
		bounds.TicksPerSecond != boot.profile.ticksPerSecond || bounds.InterruptTicks > capacity.Budget ||
		bounds.TransitionTicks > boot.profile.transitionTicks || bounds.MaxPayloadBytes < capacity.MaxPayloadBytes ||
		bounds.Limits.MemoryBytes < capacity.Limits.MemoryBytes || bounds.Limits.Threads < capacity.Limits.Threads ||
		bounds.Limits.OutstandingCalls < capacity.Limits.OutstandingCalls {
		return values.Rejected(values.Unsupported)
	}
	if requested.policy != boot.policy.id {
		return values.Rejected(values.Invalid)
	}
	roles := map[values.Contract]bool{}
	for _, chosen := range requested.choices {
		roles[chosen.role] = true
	}
	if len(roles) != len(requested.choices) {
		return values.Rejected(values.Conflict)
	}
	return values.Failure{}
}

func (boot *controller) start(given settings, requested plan, system System) (string, values.Failure) {
	if boot.epoch != "" {
		return "", values.Rejected(values.Conflict)
	}
	if boot.quarantined {
		return "", values.Rejected(values.Denied)
	}
	if failure := boot.configure(given); failure.Failed {
		return "", failure
	}
	if failure := boot.validate(requested, system); failure.Failed {
		return "", failure
	}
	boot.attempts++
	now, failure := system.Now()
	if failure.Failed {
		return "", failure
	}
	epoch := "epoch-" + strconv.FormatUint(now, 10) + "-" + strconv.FormatUint(boot.attempts, 10)
	if failure := system.Initialize(epoch, requested.policy, boot.profile.capacity); failure.Failed {
		return "", failure
	}
	boot.epoch = epoch
	boot.desktop, boot.supervisor, boot.journal = role(requested, displayManager), role(requested, supervisorRole), role(requested, journalRole)
	boot.loader.Epoch, boot.loader.Ceiling = epoch, boot.profile.capacity.Limits
	boot.loader.Approved = maps.Clone(boot.policy.approved)
	boot.loader.Facilities = maps.Clone(boot.policy.facilities)
	failure = boot.bringUp(requested, system)
	if !failure.Failed {
		failure = boot.openDesktop(system)
	}
	if failure.Failed {
		boot.unwind(system)
		return "", failure
	}
	if boot.observe("boot", "epoch "+epoch+" operational", system).Failed {
		boot.missed++
	}
	return epoch, values.Failure{}
}

func (boot *controller) bringUp(requested plan, system System) values.Failure {
	for _, seed := range requested.seeds {
		if _, failure := boot.loader.Load(seed); failure.Failed {
			return failure
		}
	}
	for _, chosen := range requested.choices {
		stage, staged := boot.loader.Staged[chosen.artifact]
		if !staged || !slices.Contains(stage.Manifest.Exports, chosen.role) {
			return values.Rejected(values.Invalid)
		}
		boot.loader.Choices[chosen.role] = chosen.artifact
	}
	for _, required := range requested.roles {
		instance, failure := boot.loader.Require(required, system)
		if failure.Failed {
			return failure
		}
		boot.started = append(boot.started, instance)
	}
	now, failure := system.Now()
	if failure.Failed {
		return failure
	}
	deadline := values.Saturating(now, boot.profile.transitionTicks)
	for !boot.ready(system) {
		now, failure := system.Now()
		if failure.Failed {
			return failure
		}
		if now >= deadline {
			return values.Rejected(values.Timeout)
		}
		if _, failure := boot.run(boot.profile.capacity.Budget, system); failure.Failed {
			return failure
		}
	}
	return values.Failure{}
}

func (boot *controller) ready(system System) bool {
	return !slices.ContainsFunc(boot.started, func(instance string) bool { return !boot.loader.Ready(instance, system) })
}
