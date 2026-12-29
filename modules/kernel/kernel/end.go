package kernel

import (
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

	epoch.detach(process)

	if err := epoch.withdrawCallsOf(process, platform); err != nil {
		return err
	}

	if err := epoch.failCallsTo(process, platform); err != nil {
		return err
	}

	return platform.Discard(found.Domain)
}

func (epoch *Epoch) reap(platform Platform) error {
	for _, call := range slices.Sorted(maps.Keys(epoch.forwarded)) {
		if _, live := epoch.Calls[call]; live {
			continue
		}

		process := epoch.forwarded[call]
		delete(epoch.forwarded, call)

		if err := epoch.finish(process, platform); err != nil {
			return err
		}
	}

	for _, process := range slices.Sorted(maps.Keys(epoch.retiring)) {
		if epoch.called(process) {
			continue
		}

		delete(epoch.retiring, process)

		if err := epoch.finish(process, platform); err != nil {
			return err
		}
	}

	return nil
}

func (epoch *Epoch) called(process string) bool {
	for _, call := range epoch.Calls {
		if call.Provider == process {
			return true
		}
	}

	return false
}

func (epoch *Epoch) finish(process string, platform Platform) error {
	if !epoch.live(process) {
		return nil
	}

	return epoch.End(process, values.Killed, platform)
}
