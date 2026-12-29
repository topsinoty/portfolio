package boot

import (
	"maps"
	"slices"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

func (boot *Controller) unwind(system System) {
	instances := slices.Sorted(maps.Keys(boot.loader.Instances))

	for _, instance := range slices.Backward(instances) {
		boot.quarantined = boot.loader.Deactivate(instance, system).Failed || boot.quarantined
	}

	boot.desktop = values.Contract{}
	boot.supervisor = values.Contract{}
	boot.journal = values.Contract{}

	boot.faults = []string{}
	boot.finished = []loader.Launched{}

	if boot.epoch != "" {
		epoch := boot.epoch
		boot.epoch = ""
		boot.quarantined = system.Halt(epoch).Failed || boot.quarantined
	}

	boot.started = []string{}
}

func (boot *Controller) Shutdown(epoch string, system System) values.Failure {
	if boot.epoch == "" || boot.epoch != epoch {
		return values.Rejected(values.Closed)
	}

	boot.unwind(system)

	if boot.quarantined {
		return values.Rejected(values.Busy)
	}

	return values.Failure{}
}

func (boot *Controller) run(budget uint64, system System) (bool, values.Failure) {
	now, failure := system.Now()

	if failure.Failed {
		return false, failure
	}

	deadline := values.Saturating(now, budget)

	for {
		ready, failure := system.Run(budget)

		if failure.Failed {
			return false, failure
		}

		served, failure := boot.serveAll(system)

		if failure.Failed {
			return false, failure
		}

		moved, failure := boot.settle(system)

		if failure.Failed || !ready && !served && !moved {
			return false, failure
		}

		if now, failure = system.Now(); failure.Failed || now >= deadline {
			return true, failure
		}
	}
}

func (boot *Controller) settle(system System) (bool, values.Failure) {
	now, failure := system.Now()

	if failure.Failed {
		return false, failure
	}

	if failure := boot.loader.Sweep(system); failure.Failed {
		return false, failure
	}

	for _, module := range boot.loader.Faulted(system) {
		boot.faults = append(boot.faults, module+" faulted and was stopped")
	}

	finished, failure := boot.loader.Finished(system)
	boot.finished = append(boot.finished, finished...)

	if failure.Failed {
		return false, failure
	}

	settled, failure := boot.loader.Settle(now, system)

	if failure.Failed {
		return false, failure
	}

	for _, found := range settled {
		if found.Waiter == "" {
			continue
		}

		if failure := reply(found.Waiter, replacement(found), found.Failure, system); failure.Failed {
			return false, failure
		}
	}

	return len(settled) > 0 || len(finished) > 0, values.Failure{}
}

func replacement(settled loader.Settled) map[string]string {
	return map[string]string{"replacement": settled.Replacement}
}
