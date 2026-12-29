package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"maps"
	"slices"
)

func (epoch *Epoch) controls(caller Caller, action string) bool {
	return caller.trusted() || epoch.Holds(caller.Process, processService, action)
}

func (epoch *Epoch) ordinaryThreads() int {
	return epoch.Capacity.Threads - min(epoch.Capacity.ControlThreads, epoch.Capacity.Threads)
}

func (epoch *Epoch) Stage(caller Caller, staged values.Staged) values.Failure {
	if !caller.trusted() {
		return values.Rejected(values.Denied)
	}

	epoch.staged[staged.Module] = staged

	return values.Failure{}
}

func (epoch *Epoch) Spawn(caller Caller, module string, platform Platform) (string, values.Failure) {
	if !epoch.controls(caller, "Spawn") {
		return "", values.Rejected(values.Denied)
	}

	staged, known := epoch.staged[module]

	if !known {
		return "", values.Rejected(values.Missing)
	}

	if epoch.LiveThreads()+1 > epoch.ordinaryThreads() {
		return "", values.Rejected(values.Exhausted)
	}

	domain, failure := platform.Prepare(staged.Profile, staged.Image)

	if failure.Failed {
		return "", failure
	}

	process := epoch.fresh("process")
	thread := epoch.fresh("thread")

	needs := map[values.Need]bool{}

	for _, need := range staged.Needs {
		needs[need] = true
	}

	epoch.Processes[process] = &Process{
		Module:    staged.Module,
		Domain:    domain,
		Profile:   staged.Profile,
		Limits:    staged.Limits,
		Needs:     needs,
		Roles:     staged.Roles,
		Suspended: true,
		Threads:   []string{thread},
	}

	epoch.Threads[thread] = &Thread{Process: process, State: values.Suspended}

	return process, values.Failure{}
}

func (epoch *Epoch) ForkThread(
	caller Caller,
	process, entry string,
	payload []byte,
	platform Platform,
) (string, values.Failure) {
	if !caller.is(process) && !epoch.controls(caller, "ForkThread") {
		return "", values.Rejected(values.Denied)
	}

	if entry == "" {
		return "", values.Rejected(values.Invalid)
	}

	owner, found := epoch.Processes[process]

	if !found {
		return "", values.Rejected(values.Missing)
	}

	if owner.End != nil {
		return "", values.Rejected(values.Closed)
	}

	live := 0

	for _, id := range owner.Threads {
		if thread, known := epoch.Threads[id]; known && thread.State != values.Terminated {
			live++
		}
	}

	if live+1 > owner.Limits.Threads || epoch.LiveThreads()+1 > epoch.ordinaryThreads() {
		return "", values.Rejected(values.Exhausted)
	}

	thread := epoch.fresh("thread")

	if failure := platform.Transfer(owner.Domain, thread, entry, payload); failure.Failed {
		if stopped := epoch.End(process, values.Faulted, platform); stopped.Failed {
			return "", stopped
		}

		return "", values.Rejected(values.Closed)
	}

	epoch.Threads[thread] = &Thread{Process: process, State: values.Suspended}

	owner.Threads = append(owner.Threads, thread)

	if !owner.Suspended {
		epoch.release(thread)
	}

	return thread, values.Failure{}
}

func (epoch *Epoch) Inspect(target string) (values.State, values.Failure) {
	if thread, found := epoch.Threads[target]; found {
		return thread.State, values.Failure{}
	}

	process, found := epoch.Processes[target]

	switch {
	case !found:
		return values.Terminated, values.Rejected(values.Missing)
	case process.End != nil:
		return values.Terminated, values.Failure{}
	case process.Suspended:
		return values.Suspended, values.Failure{}
	}

	return values.Active, values.Failure{}
}

func (epoch *Epoch) Suspend(caller Caller, target string) values.Failure {
	return epoch.mark(caller, target, "Suspend", true)
}

func (epoch *Epoch) Resume(caller Caller, target string) values.Failure {
	return epoch.mark(caller, target, "Resume", false)
}

func (epoch *Epoch) mark(caller Caller, target, action string, suspended bool) values.Failure {
	owner := target

	if thread, found := epoch.Threads[target]; found {
		owner = thread.Process
	}

	if !caller.is(owner) && !epoch.controls(caller, action) {
		return values.Rejected(values.Denied)
	}

	state, failure := epoch.Inspect(target)

	if failure.Failed {
		return failure
	}

	if state == values.Terminated {
		return values.Rejected(values.Closed)
	}

	if process, found := epoch.Processes[target]; found {
		process.Suspended = suspended
	} else if thread, found := epoch.Threads[target]; found {
		thread.Suspended = suspended
	}

	epoch.settle()

	return values.Failure{}
}

func (epoch *Epoch) Wait(caller Caller, process string) (values.Ended, values.Failure) {
	if caller.is(process) {
		return values.Ended{}, values.Rejected(values.Conflict)
	}

	if !epoch.controls(caller, "Wait") {
		return values.Ended{}, values.Rejected(values.Denied)
	}

	found, known := epoch.Processes[process]

	if !known {
		return values.Ended{}, values.Rejected(values.Missing)
	}

	if found.End == nil {
		return values.Ended{}, values.Rejected(values.Busy)
	}

	return *found.End, values.Failure{}
}

func (epoch *Epoch) Kill(caller Caller, process string, platform Platform) values.Failure {
	if !epoch.controls(caller, "Kill") {
		return values.Rejected(values.Denied)
	}

	return epoch.End(process, values.Killed, platform)
}

func (epoch *Epoch) End(process string, end values.End, platform Platform) values.Failure {
	found, known := epoch.Processes[process]

	if !known {
		return values.Rejected(values.Missing)
	}

	if found.End != nil {
		return values.Rejected(values.Closed)
	}

	found.End = &values.Ended{End: end}

	for _, id := range found.Threads {
		if thread, live := epoch.Threads[id]; live {
			thread.State = values.Terminated
		}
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

	if failure := epoch.closeProcessLinks(process, platform); failure.Failed {
		return failure
	}

	return platform.Discard(found.Domain)
}
