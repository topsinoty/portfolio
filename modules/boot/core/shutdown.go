package core

import (
	"errors"

	"github.com/topsinoty/topsi-lib/go/values"
)

func (live *epoch) shutdown() (unconfirmed error) {
	live.loader.Close()

	unfinished := live.finishAdmittedWork()
	unstopped := live.loader.StopUnpublished()
	undrained := live.withdrawServices()

	live.collectReports()
	live.recordReports()

	return errors.Join(unfinished, unstopped, undrained, live.halt())
}

func (live *epoch) finishAdmittedWork() error {
	now, err := live.system.Now()
	deadline := values.Saturating(now, live.clock.TransitionTicks)
	working := true

	for err == nil && working && now < deadline {
		if working, err = live.run(live.clock.InterruptTicks); err == nil {
			now, err = live.system.Now()
		}
	}

	return err
}

func (live *epoch) withdrawServices() error {
	for {
		withdrawn, refused := live.loader.WithdrawUnused(live.journal)

		if refused != nil || !withdrawn {
			return refused
		}

		_, failed := live.run(live.clock.InterruptTicks)

		if refused := errors.Join(failed, live.loader.StopUnpublished()); refused != nil {
			return refused
		}
	}
}
