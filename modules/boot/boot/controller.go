package boot

import (
	"maps"
	"slices"
	"strconv"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type Choice struct {
	Role     values.Contract
	Artifact string
}

type Plan struct {
	Profile string
	Policy  string
	Roles   []values.Contract
	Choices []Choice
	Seeds   [][]byte
}

type Controller struct {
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
}

func (boot *Controller) configure(given Settings) values.Failure {
	declared, failure := parseProfile(given.Profile)
	if failure.Failed {
		return failure
	}
	decided, failure := parsePolicy(given.Policy)
	if failure.Failed {
		return failure
	}
	catalog, failure := parseCatalog(given.Catalog, given.Bundles)
	if failure.Failed {
		return failure
	}
	boot.profile, boot.policy = declared, decided
	boot.loader = loader.New(declared.id, catalog, declared.maxArtifact)
	return values.Failure{}
}

func (boot *Controller) validate(requested Plan, system System) values.Failure {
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
	if requested.Profile != boot.profile.id || !slices.Contains(probed.Profiles, requested.Profile) ||
		bounds.TicksPerSecond != boot.profile.ticksPerSecond || bounds.InterruptTicks > capacity.Budget ||
		bounds.TransitionTicks > boot.profile.transitionTicks || bounds.MaxPayloadBytes < capacity.MaxPayloadBytes ||
		bounds.Limits.MemoryBytes < capacity.Limits.MemoryBytes || bounds.Limits.Threads < capacity.Limits.Threads ||
		bounds.Limits.OutstandingCalls < capacity.Limits.OutstandingCalls {
		return values.Rejected(values.Unsupported)
	}
	if requested.Policy != boot.policy.id {
		return values.Rejected(values.Invalid)
	}
	roles := map[values.Contract]bool{}
	for _, chosen := range requested.Choices {
		roles[chosen.Role] = true
	}
	if len(roles) != len(requested.Choices) {
		return values.Rejected(values.Conflict)
	}
	return values.Failure{}
}

func (boot *Controller) Start(given Settings, requested Plan, system System) (string, values.Failure) {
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
	if failure := system.Initialize(epoch, requested.Policy, boot.profile.capacity); failure.Failed {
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
	_ = boot.observe("boot", "epoch "+epoch+" operational", system)
	return epoch, values.Failure{}
}

func (boot *Controller) bringUp(requested Plan, system System) values.Failure {
	for _, seed := range requested.Seeds {
		if _, failure := boot.loader.Load(seed); failure.Failed {
			return failure
		}
	}
	for _, chosen := range requested.Choices {
		stage, staged := boot.loader.Staged[chosen.Artifact]
		if !staged || !slices.Contains(stage.Manifest.Exports, chosen.Role) {
			return values.Rejected(values.Invalid)
		}
		boot.loader.Choices[chosen.Role] = chosen.Artifact
	}
	for _, required := range requested.Roles {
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

func (boot *Controller) ready(system System) bool {
	return !slices.ContainsFunc(boot.started, func(instance string) bool { return !boot.loader.Ready(instance, system) })
}
