package main

import (
	"maps"
	"slices"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/bootloader/loader"
)

func (boot *controller) unwind(platform kernel.Platform) {
	instances := slices.Sorted(maps.Keys(boot.loader.Instances))
	for _, instance := range slices.Backward(instances) {
		if epoch, failure := boot.kernel.Epoch(); !failure.Failed {
			boot.quarantined = boot.loader.Deactivate(instance, epoch, platform).Failed || boot.quarantined
		}
	}
	boot.desktop, boot.supervisor, boot.journal = kernel.Contract{}, kernel.Contract{}, kernel.Contract{}
	boot.faults = []string{}
	if boot.epoch != "" {
		epoch := boot.epoch
		boot.epoch = ""
		boot.quarantined = boot.kernel.Halt(kernel.Controller, epoch, platform).Failed || boot.quarantined
	}
	boot.started = []string{}
}

func (boot *controller) shutdown(epoch string, platform kernel.Platform) kernel.Failure {
	if boot.epoch == "" || boot.epoch != epoch {
		return kernel.Rejected(kernel.Closed)
	}
	boot.unwind(platform)
	if boot.quarantined {
		return kernel.Rejected(kernel.Busy)
	}
	return kernel.Failure{}
}

func (boot *controller) run(budget uint64, platform kernel.Platform) (bool, kernel.Failure) {
	now, failure := platform.Now()
	if failure.Failed {
		return false, failure
	}
	deadline := kernel.Saturating(now, budget)
	for {
		epoch, failure := boot.kernel.Epoch()
		if failure.Failed {
			return false, failure
		}
		turn, failure := epoch.Turn(platform)
		if failure.Failed {
			return false, failure
		}
		if turn.Idle {
			return false, kernel.Failure{}
		}
		if turn.Delivery != nil {
			if failure := boot.serve(*turn.Delivery, platform); failure.Failed {
				return false, failure
			}
		}
		if failure := boot.settle(platform); failure.Failed {
			return false, failure
		}
		now, failure := platform.Now()
		if failure.Failed {
			return false, failure
		}
		if now >= deadline {
			epoch, failure := boot.kernel.Epoch()
			return len(epoch.Ready) > 0, failure
		}
	}
}

func (boot *controller) settle(platform kernel.Platform) kernel.Failure {
	now, failure := platform.Now()
	if failure.Failed {
		return failure
	}
	epoch, failure := boot.kernel.Epoch()
	if failure.Failed {
		return failure
	}
	if failure := boot.loader.Sweep(epoch); failure.Failed {
		return failure
	}
	faulted, failure := boot.loader.Invoke(epoch, platform)
	if failure.Failed {
		return failure
	}
	boot.faults = append(boot.faults, faulted...)
	settled, failure := boot.loader.Settle(now, epoch, platform)
	if failure.Failed {
		return failure
	}
	for _, found := range settled {
		if found.Waiter == "" {
			continue
		}
		if failure := boot.reply(found.Waiter, replacement(found), found.Failure, platform); failure.Failed {
			return failure
		}
	}
	return kernel.Failure{}
}

func replacement(settled loader.Settled) map[string]string {
	return map[string]string{"replacement": settled.Replacement}
}
