package kernel

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) controls(caller Caller, action string) bool {
	return caller.trusted() || epoch.Holds(caller.Process, processService, action)
}

func (epoch *Epoch) ordinaryThreads() int {
	return epoch.Capacity.Threads - min(epoch.Capacity.ControlThreads, epoch.Capacity.Threads)
}

func (epoch *Epoch) Stage(caller Caller, staged values.Staged) error {
	if !caller.trusted() {
		return values.Denied
	}

	epoch.staged[staged.Module] = staged

	return nil
}

func (epoch *Epoch) Spawn(caller Caller, module string, platform Platform) (string, error) {
	if !epoch.controls(caller, "Spawn") {
		return "", values.Denied
	}

	staged, known := epoch.staged[module]

	if !known {
		return "", values.Missing
	}

	if epoch.LiveThreads()+1 > epoch.ordinaryThreads() {
		return "", values.Exhausted
	}

	domain, err := platform.Prepare(staged.Profile, staged.Image)

	if err != nil {
		return "", err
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

	return process, nil
}

func (epoch *Epoch) ForkThread(
	caller Caller,
	process, entry string,
	payload []byte,
	platform Platform,
) (string, error) {
	if !caller.is(process) && !epoch.controls(caller, "ForkThread") {
		return "", values.Denied
	}

	if entry == "" {
		return "", values.Invalid
	}

	owner, found := epoch.Processes[process]

	if !found {
		return "", values.Missing
	}

	if owner.End != nil {
		return "", values.Closed
	}

	live := 0

	for _, id := range owner.Threads {
		if thread, known := epoch.Threads[id]; known && thread.State != values.Terminated {
			live++
		}
	}

	if live+1 > owner.Limits.Threads || epoch.LiveThreads()+1 > epoch.ordinaryThreads() {
		return "", values.Exhausted
	}

	thread := epoch.fresh("thread")

	if err := platform.Transfer(owner.Domain, thread, entry, payload); err != nil {
		if stopped := epoch.End(process, values.Faulted, platform); stopped != nil {
			return "", stopped
		}

		return "", values.Closed
	}

	epoch.Threads[thread] = &Thread{Process: process, State: values.Suspended}

	owner.Threads = append(owner.Threads, thread)

	if !owner.Suspended {
		epoch.release(thread)
	}

	return thread, nil
}

func (epoch *Epoch) Inspect(target string) (values.State, error) {
	if thread, found := epoch.Threads[target]; found {
		return thread.State, nil
	}

	process, found := epoch.Processes[target]

	switch {
	case !found:
		return values.Terminated, values.Missing
	case process.End != nil:
		return values.Terminated, nil
	case process.Suspended:
		return values.Suspended, nil
	}

	return values.Active, nil
}

func (epoch *Epoch) Suspend(caller Caller, target string) error {
	return epoch.mark(caller, target, "Suspend", true)
}

func (epoch *Epoch) Resume(caller Caller, target string) error {
	return epoch.mark(caller, target, "Resume", false)
}

func (epoch *Epoch) mark(caller Caller, target, action string, suspended bool) error {
	owner := target

	if thread, found := epoch.Threads[target]; found {
		owner = thread.Process
	}

	if !caller.is(owner) && !epoch.controls(caller, action) {
		return values.Denied
	}

	state, err := epoch.Inspect(target)

	if err != nil {
		return err
	}

	if state == values.Terminated {
		return values.Closed
	}

	if process, found := epoch.Processes[target]; found {
		process.Suspended = suspended
	} else if thread, found := epoch.Threads[target]; found {
		thread.Suspended = suspended
	}

	epoch.settle()

	return nil
}

func (epoch *Epoch) Wait(caller Caller, process string) (values.Ended, error) {
	if caller.is(process) {
		return values.Ended{}, values.Conflict
	}

	if !epoch.controls(caller, "Wait") {
		return values.Ended{}, values.Denied
	}

	found, known := epoch.Processes[process]

	if !known {
		return values.Ended{}, values.Missing
	}

	if found.End == nil {
		return values.Ended{}, values.Busy
	}

	return *found.End, nil
}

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

	if err := epoch.closeProcessLinks(process, platform); err != nil {
		return err
	}

	return platform.Discard(found.Domain)
}
