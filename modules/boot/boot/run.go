package boot

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

func (live *epoch) advance(budget uint64) (bool, error) {
	_, _ = live.call(live.supervisor, "Investigate", empty)

	live.report()

	return live.run(budget)
}

func (live *epoch) report() {
	faults := live.faults
	live.faults = []string{}

	for _, fault := range faults {
		live.observe("program", fault)
	}
}

func (live *epoch) run(budget uint64) (bool, error) {
	now, err := live.system.Now()

	if err != nil {
		return false, err
	}

	deadline := values.Saturating(now, budget)

	for {
		ready, err := live.system.Run(budget)

		if err != nil {
			return false, err
		}

		served, err := live.serveAll()

		if err != nil {
			return false, err
		}

		moved, err := live.settle(now)

		if err != nil || !ready && !served && !moved {
			return false, err
		}

		if now, err = live.system.Now(); err != nil || now >= deadline {
			return true, err
		}
	}
}

func (live *epoch) settle(now uint64) (bool, error) {
	if err := live.loader.Sweep(); err != nil {
		return false, err
	}

	for _, module := range live.loader.Faulted() {
		live.faults = append(live.faults, module+" faulted and was stopped")
	}

	moved, err := live.loader.Reap()

	for _, module := range live.loader.Stopped() {
		live.faults = append(live.faults, module+" was stopped before it ended")
	}

	if err != nil {
		return false, err
	}

	settled, err := live.loader.Settle(now)

	for _, found := range settled {
		if found.Waiter == "" {
			continue
		}

		result := output{"replacement": found.Replacement}
		err = errors.Join(err, live.reply(found.Waiter, result, found.Err))
	}

	return len(settled) > 0 || moved, err
}
