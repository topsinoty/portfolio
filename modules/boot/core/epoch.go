package core

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
)

const (
	journalService    = "os.journal#Journal"
	desktopService    = "os.displaymanager#DisplayManager"
	supervisorService = "os.supervisor#Supervisor"
	openDesktop       = "OpenDesktop"
)

type epoch struct {
	id         string
	system     System
	encoding   Encoding
	loader     *loader.Loader
	clock      clock
	desktop    values.Contract
	supervisor values.Contract
	journal    values.Contract
	packages   values.Contract
	reports    reports
}

func newEpoch(
	id string,
	system System,
	encoding Encoding,
	declared profile,
	policy Policy,
	plan Plan,
	staging *loader.Staging,
) *epoch {
	allowed := loader.Policy{
		Ceiling:         declared.Limits,
		Approve:         policy.Approve,
		Facilities:      policy.Facilities,
		TransitionTicks: declared.Clock.TransitionTicks,
	}

	return &epoch{
		id:         id,
		system:     system,
		encoding:   encoding,
		loader:     loader.New(id, staging, allowed, system, system, encoding),
		clock:      declared.Clock,
		desktop:    plan.role(desktopService),
		supervisor: plan.role(supervisorService),
		journal:    plan.role(journalService),
		packages:   plan.role(packagesService),
	}
}

func (live *epoch) start(plan Plan, staging *loader.Staging) error {
	if err := stageSeeds(plan, staging); err != nil {
		return err
	}

	instances, err := live.startProviders(plan.Roles)

	if err != nil {
		return err
	}

	if err := live.awaitReady(instances); err != nil {
		return err
	}

	live.resumePackages()

	if live.desktop.Service == "" {
		return nil
	}

	_, err = live.call(live.desktop, openDesktop, noInput)

	return err
}

func stageSeeds(plan Plan, staging *loader.Staging) error {
	for _, seed := range plan.Seeds {
		if _, err := staging.Load(seed); err != nil {
			return err
		}
	}

	for _, choice := range plan.Choices {
		if err := staging.Choose(choice.Role, choice.Module); err != nil {
			return err
		}
	}

	return nil
}

func (live *epoch) startProviders(roles []values.Contract) ([]string, error) {
	var instances []string

	for _, role := range roles {
		instance, err := live.loader.Require(role)

		if err != nil {
			return nil, err
		}

		instances = append(instances, instance)
	}

	return instances, nil
}

func (live *epoch) awaitReady(instances []string) error {
	now, err := live.system.Now()

	if err != nil {
		return err
	}

	deadline := values.Saturating(now, live.clock.TransitionTicks)

	starting := func(instance string) bool {
		return !live.loader.Ready(instance)
	}

	for slices.ContainsFunc(instances, starting) {
		if slices.ContainsFunc(instances, live.loader.Lost) {
			return values.Failed
		}

		now, err := live.system.Now()

		if err != nil {
			return err
		}

		if now >= deadline {
			return values.Timeout
		}

		if _, err := live.run(live.clock.InterruptTicks); err != nil {
			return err
		}
	}

	return nil
}

func (live *epoch) halt() error {
	return errors.Join(live.loader.StopAll(), live.system.Halt(live.id))
}
