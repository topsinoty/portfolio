package boot

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

const refusalLimit = 16

func (live *epoch) advance(budget uint64) (bool, error) {
	_, _ = live.call(live.supervisor, "Investigate", empty)

	live.report()

	return live.run(budget)
}

func (live *epoch) report() {
	for len(live.faults) > 0 {
		err := live.observe("program", live.faults[0])

		if unrecorded(err) {
			live.refusals++

			if live.refusals == refusalLimit {
				live.faults = nil
				live.refusals = 0
			}

			return
		}

		live.faults = live.faults[1:]
		live.refusals = 0

		if err != nil {
			return
		}
	}
}

func unrecorded(err error) bool {
	_, refused := errors.AsType[values.Reason](err)

	return refused && !errors.Is(err, values.Missing) || errors.Is(err, values.Cancelled)
}

func (live *epoch) drain() error {
	live.closing = true

	now, err := live.system.Now()
	deadline := values.Saturating(now, live.clock.TransitionTicks)
	working := true

	for err == nil && working && now < deadline {
		if working, err = live.run(live.clock.InterruptTicks); err == nil {
			now, err = live.system.Now()
		}
	}

	refused := errors.Join(err, live.loader.EndChildren())

	live.noteStopped()
	live.report()

	return refused
}

func (live *epoch) noteStopped() {
	for _, module := range live.loader.Stopped() {
		live.faults = append(live.faults, module+" was stopped before it ended")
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
		if live.loader.Supplies(module, live.journal) {
			continue
		}

		live.faults = append(live.faults, module+" faulted and was stopped")
	}

	moved, err := live.loader.Reap()

	live.noteStopped()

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
