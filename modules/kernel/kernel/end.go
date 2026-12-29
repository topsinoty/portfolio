package kernel

import (
	"errors"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) Kill(caller Caller, process string, platform Platform) error {
	if !epoch.controls(caller, "Kill") {
		return values.Denied
	}

	return epoch.End(process, values.Killed, platform)
}

func (epoch *Epoch) End(process string, end values.End, platform Platform) error {
	found, known := epoch.Processes[process]

	if !known {
		return values.Missing
	}

	if found.End != nil {
		return values.Closed
	}

	found.End = &values.Ended{End: end}

	for _, id := range found.Threads {
		epoch.Threads[id].State = values.Terminated
	}

	epoch.Ready = slices.DeleteFunc(epoch.Ready, func(id string) bool {
		return slices.Contains(found.Threads, id)
	})

	maps.DeleteFunc(epoch.Leases, func(_ string, lease Lease) bool {
		return lease.Process == process
	})

	maps.DeleteFunc(epoch.Grants, func(_ string, right values.Right) bool {
		return right.Subject == process
	})

	epoch.closeLinksOf(process)

	refused := errors.Join(
		epoch.withdrawCallsOf(process, platform),
		epoch.failCallsTo(process, platform),
		platform.Discard(found.Domain),
	)

	epoch.updateReadiness()

	return refused
}

func (epoch *Epoch) endRetired(platform Platform) error {
	var refused error

	for _, process := range slices.SortedFunc(maps.Keys(epoch.retiring), inOrder) {
		if epoch.owesAnswer(process) {
			continue
		}

		delete(epoch.retiring, process)

		refused = errors.Join(refused, epoch.killIfLive(process, platform))
	}

	return refused
}

func (epoch *Epoch) owesAnswer(process string) bool {
	for _, call := range epoch.Calls {
		if call.Provider == process && !call.Abandoned {
			return true
		}
	}

	return false
}

func (epoch *Epoch) killIfLive(process string, platform Platform) error {
	if !epoch.isLive(process) {
		return nil
	}

	return epoch.End(process, values.Killed, platform)
}
