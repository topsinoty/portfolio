package boot

import (
	"slices"
	"strconv"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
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
	quarantined bool
	attempts    uint64
}

func (boot *Controller) Start(given Settings, requested Plan, system System) (string, error) {
	if boot.epoch != "" {
		return "", values.Conflict
	}

	if boot.quarantined {
		return "", values.Denied
	}

	if err := boot.configure(given); err != nil {
		return "", err
	}

	if err := boot.validate(requested, system); err != nil {
		return "", err
	}

	boot.attempts++

	now, err := system.Now()

	if err != nil {
		return "", err
	}

	epoch := "epoch-" + strconv.FormatUint(now, 10) + "-" + strconv.FormatUint(boot.attempts, 10)

	if err := system.Initialize(epoch, requested.Policy, boot.profile.capacity()); err != nil {
		return "", err
	}

	boot.epoch = epoch
	boot.desktop = role(requested, displayManager)
	boot.supervisor = role(requested, supervisorRole)
	boot.journal = role(requested, journalRole)
	boot.loader.Epoch = epoch

	if err := boot.bringUp(requested, system); err != nil {
		boot.unwind(system)

		return "", err
	}

	boot.observe("boot", "epoch "+epoch+" operational", system)

	return epoch, nil
}

func (boot *Controller) configure(given Settings) error {
	declared, loading, err := open(given)

	if err != nil {
		return err
	}

	decided, err := input.JSON[policy](given.Policy, "required")

	if err != nil {
		return err
	}

	loading.Ceiling = declared.Limits
	loading.Approved = libauthpol.New(decided.Approve)
	loading.Facilities = decided.Facilities

	boot.profile = declared
	boot.policy = decided
	boot.loader = loading

	return nil
}

func (boot *Controller) validate(requested Plan, system System) error {
	probed, err := system.Probe()

	if err != nil {
		return err
	}

	for _, facility := range boot.policy.Facilities {
		if !slices.Contains(probed.Facilities, facility.Service) {
			return values.Unsupported
		}
	}

	offered := slices.Contains(probed.Profiles, requested.Profile)

	if requested.Profile != boot.profile.ID || !offered || !boot.profile.met(probed.Bounds) {
		return values.Unsupported
	}

	if requested.Policy != boot.policy.ID {
		return values.Invalid
	}

	roles := map[values.Contract]bool{}

	for _, chosen := range requested.Choices {
		roles[chosen.Role] = true
	}

	if len(roles) != len(requested.Choices) {
		return values.Conflict
	}

	return nil
}

func (boot *Controller) bringUp(requested Plan, system System) error {
	if err := boot.stage(requested); err != nil {
		return err
	}

	started, err := boot.require(requested.Roles, system)

	if err != nil {
		return err
	}

	if err := boot.await(started, system); err != nil {
		return err
	}

	return boot.openDesktop(system)
}

func (boot *Controller) stage(requested Plan) error {
	for _, seed := range requested.Seeds {
		if _, err := boot.loader.Load(seed); err != nil {
			return err
		}
	}

	for _, chosen := range requested.Choices {
		if err := boot.loader.Choose(chosen.Role, chosen.Artifact); err != nil {
			return err
		}
	}

	return nil
}

func (boot *Controller) require(roles []values.Contract, system System) ([]string, error) {
	var started []string

	for _, required := range roles {
		instance, err := boot.loader.Require(required, system)

		if err != nil {
			return started, err
		}

		started = append(started, instance)
	}

	return started, nil
}

func (boot *Controller) await(started []string, system System) error {
	now, err := system.Now()

	if err != nil {
		return err
	}

	deadline := values.Saturating(now, boot.profile.Clock.TransitionTicks)

	starting := func(instance string) bool {
		return !boot.loader.Ready(instance, system)
	}

	for slices.ContainsFunc(started, starting) {
		now, err := system.Now()

		if err != nil {
			return err
		}

		if now >= deadline {
			return values.Timeout
		}

		if _, err := boot.run(boot.profile.Clock.InterruptTicks, system); err != nil {
			return err
		}
	}

	return nil
}
