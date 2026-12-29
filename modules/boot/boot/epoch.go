package boot

import (
	"slices"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

const (
	journalRole    = "os.journal#Journal"
	displayManager = "os.displaymanager#DisplayManager"
	supervisorRole = "os.supervisor#Supervisor"
)

type epoch struct {
	id         string
	system     System
	loader     *loader.Loader
	clock      clock
	desktop    values.Contract
	supervisor values.Contract
	journal    values.Contract
	faults     []string
	refusals   int
	closing    bool
}

func role(requested Plan, service string) values.Contract {
	for _, found := range requested.Roles {
		if found.Service == service {
			return found
		}
	}

	return values.Contract{}
}

func (live *epoch) bringUp(requested Plan) error {
	if err := live.stage(requested); err != nil {
		return err
	}

	started, err := live.require(requested.Roles)

	if err != nil {
		return err
	}

	if err := live.await(started); err != nil {
		return err
	}

	return live.openDesktop()
}

func (live *epoch) stage(requested Plan) error {
	for _, seed := range requested.Seeds {
		if _, err := live.loader.Load(seed); err != nil {
			return err
		}
	}

	for _, chosen := range requested.Choices {
		if err := live.loader.Choose(chosen.Role, chosen.Module); err != nil {
			return err
		}
	}

	return nil
}

func (live *epoch) require(roles []values.Contract) ([]string, error) {
	var started []string

	for _, required := range roles {
		instance, err := live.loader.Require(required)

		if err != nil {
			return started, err
		}

		started = append(started, instance)
	}

	return started, nil
}

func (live *epoch) await(started []string) error {
	now, err := live.system.Now()

	if err != nil {
		return err
	}

	deadline := values.Saturating(now, live.clock.TransitionTicks)

	starting := func(instance string) bool {
		return !live.loader.Ready(instance)
	}

	for slices.ContainsFunc(started, starting) {
		if slices.ContainsFunc(started, live.loader.Lost) {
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

func (live *epoch) openDesktop() error {
	if live.desktop.Service == "" {
		return nil
	}

	_, err := live.call(live.desktop, "OpenDesktop", empty)

	return err
}
