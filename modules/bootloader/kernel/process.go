package kernel

import (
	"maps"
	"slices"
)

type Staged struct {
	Module  string
	Profile string
	Image   []byte
	Limits  Limits
	Needs   []Need
	Roles   []string
}

func (epoch *Epoch) controls(caller Caller, action string) bool {
	return caller.trusted() || epoch.Holds(caller.Process, "os.process#Process", action)
}

func (epoch *Epoch) ordinaryThreads() int {
	return epoch.Capacity.Threads - min(epoch.Capacity.ControlThreads, epoch.Capacity.Threads)
}

func (epoch *Epoch) Spawn(caller Caller, staged Staged, platform Platform) (string, Failure) {
	if !epoch.controls(caller, "Spawn") {
		return "", Rejected(Denied)
	}
	if epoch.LiveThreads()+1 > epoch.ordinaryThreads() {
		return "", Rejected(Exhausted)
	}
	domain, failure := platform.Prepare(staged.Profile, staged.Image)
	if failure.Failed {
		return "", failure
	}
	process := epoch.fresh("process")
	thread := epoch.fresh("thread")
	needs := map[Need]bool{}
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
	epoch.Threads[thread] = &Thread{Process: process, State: Suspended}
	return process, Failure{}
}

func (epoch *Epoch) ForkThread(caller Caller, process, entry string, payload []byte, platform Platform) (string, Failure) {
	if !caller.is(process) && !epoch.controls(caller, "ForkThread") {
		return "", Rejected(Denied)
	}
	owner, found := epoch.Processes[process]
	if !found {
		return "", Rejected(Missing)
	}
	if owner.End != nil {
		return "", Rejected(Closed)
	}
	live := 0
	for _, id := range owner.Threads {
		if thread, known := epoch.Threads[id]; known && thread.State != Terminated {
			live++
		}
	}
	if live+1 > owner.Limits.Threads || epoch.LiveThreads()+1 > epoch.ordinaryThreads() {
		return "", Rejected(Exhausted)
	}
	thread := epoch.fresh("thread")
	if failure := platform.Transfer(owner.Domain, thread, entry, payload); failure.Failed {
		return "", failure
	}
	epoch.Threads[thread] = &Thread{Process: process, State: Suspended}
	owner.Threads = append(owner.Threads, thread)
	if !owner.Suspended {
		epoch.release(thread)
	}
	return thread, Failure{}
}

func (epoch *Epoch) Inspect(target string) (State, Failure) {
	if thread, found := epoch.Threads[target]; found {
		return thread.State, Failure{}
	}
	process, found := epoch.Processes[target]
	switch {
	case !found:
		return Terminated, Rejected(Missing)
	case process.End != nil:
		return Terminated, Failure{}
	case process.Suspended:
		return Suspended, Failure{}
	}
	return Active, Failure{}
}

func (epoch *Epoch) Suspend(caller Caller, target string) Failure {
	return epoch.mark(caller, target, "Suspend", true)
}

func (epoch *Epoch) Resume(caller Caller, target string) Failure {
	return epoch.mark(caller, target, "Resume", false)
}

func (epoch *Epoch) mark(caller Caller, target, action string, suspended bool) Failure {
	owner := target
	if thread, found := epoch.Threads[target]; found {
		owner = thread.Process
	}
	if !caller.is(owner) && !epoch.controls(caller, action) {
		return Rejected(Denied)
	}
	state, failure := epoch.Inspect(target)
	if failure.Failed {
		return failure
	}
	if state == Terminated {
		return Rejected(Closed)
	}
	if process, found := epoch.Processes[target]; found {
		process.Suspended = suspended
	} else if thread, found := epoch.Threads[target]; found {
		thread.Suspended = suspended
	}
	epoch.settle()
	return Failure{}
}

func (epoch *Epoch) Wait(caller Caller, process string) (*Ended, Failure) {
	if caller.is(process) {
		return &Ended{}, Rejected(Conflict)
	}
	if !epoch.controls(caller, "Wait") {
		return &Ended{}, Rejected(Denied)
	}
	found, known := epoch.Processes[process]
	if !known {
		return &Ended{}, Rejected(Missing)
	}
	return found.End, Failure{}
}

func (epoch *Epoch) Kill(caller Caller, process string, platform Platform) Failure {
	if !epoch.controls(caller, "Kill") {
		return Rejected(Denied)
	}
	return epoch.End(process, Killed, platform)
}

func (epoch *Epoch) End(process string, end End, platform Platform) Failure {
	found, known := epoch.Processes[process]
	if !known {
		return Rejected(Missing)
	}
	if found.End != nil {
		return Rejected(Closed)
	}
	found.End = &Ended{End: end}
	for _, id := range found.Threads {
		if thread, live := epoch.Threads[id]; live {
			thread.State = Terminated
		}
	}
	epoch.Ready = slices.DeleteFunc(epoch.Ready, func(id string) bool {
		return slices.Contains(found.Threads, id)
	})
	maps.DeleteFunc(epoch.Leases, func(_ string, lease Lease) bool {
		return lease.Process == process
	})
	maps.DeleteFunc(epoch.Grants, func(_ string, right Right) bool {
		return right.Subject == process
	})
	if failure := epoch.closeProcessLinks(process, platform); failure.Failed {
		return failure
	}
	return platform.Discard(found.Domain)
}
