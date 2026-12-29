package core

import "topsinoty.com/modules/contracts/values"

func (epoch *Epoch) Run(budget uint64) (bool, error) {
	now, err := epoch.platform.Now()
	deadline := values.Saturating(now, budget)

	for err == nil && now < deadline && !epoch.calls.waitForLoader() {
		ran, stopped := epoch.runNextThread()

		if stopped != nil || !ran {
			return false, stopped
		}

		now, err = epoch.platform.Now()
	}

	return epoch.turns.anyReady(epoch.isReady) || epoch.calls.waitForLoader(), err
}

func (epoch *Epoch) runNextThread() (bool, error) {
	if err := epoch.endRetired(); err != nil {
		return false, err
	}

	thread, found := epoch.turns.next(epoch.isReady)

	if !found {
		return false, nil
	}

	owner := epoch.processes.ownerOf(thread)
	returned, err := epoch.dispatch(owner, thread)
	misplaced := returned.Code != nil && returned.Cause != values.Exit

	if err != nil || misplaced || returned.Cause == values.Fault {
		return true, epoch.end(owner.id, values.Ended{End: values.Faulted})
	}

	switch returned.Cause {
	case values.Trap:
		return true, epoch.answerTrap(owner, thread)

	case values.Exit:
		return true, epoch.completeThread(owner, thread, returned.Code)

	case values.Expired:
		epoch.turns.letOthersPass(thread)
	}

	return true, nil
}

func (epoch *Epoch) dispatch(owner process, thread string) (values.Dispatched, error) {
	if handled, handling := epoch.calls.handledBy(thread); handling {
		epoch.calls.markDelivered(handled.id)
	}

	epoch.processes.setRunning(thread, true)
	defer epoch.processes.setRunning(thread, false)

	return epoch.platform.Dispatch(owner.domain, thread, epoch.capacity.Budget)
}

func (epoch *Epoch) isReady(thread string) bool {
	state, _ := epoch.threadState(thread)

	return state == values.Ready
}

func (epoch *Epoch) threadState(thread string) (values.State, error) {
	state, err := epoch.processes.threadState(thread)

	if state == values.Ready && !epoch.mayEnter(thread) {
		state = values.Waiting
	}

	return state, err
}

func (epoch *Epoch) mayEnter(thread string) bool {
	handled, handling := epoch.calls.handledBy(thread)

	if !handling || handled.delivered {
		return true
	}

	return epoch.processes.ownerOf(thread).serving && epoch.calls.isNext(handled)
}
