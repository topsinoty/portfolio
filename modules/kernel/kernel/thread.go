package kernel

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Thread struct {
	Process   string
	State     values.State
	Suspended bool
	Waiting   bool
	Yielding  int
	Call      string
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
		if epoch.Threads[id].State != values.Terminated {
			live++
		}
	}

	if live >= owner.Limits.Threads || epoch.LiveThreads() >= epoch.ordinaryThreads() {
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
		epoch.updateReadiness()
	}

	return thread, nil
}

func (epoch *Epoch) forgetThread(id string) {
	thread, known := epoch.Threads[id]

	if !known {
		return
	}

	same := func(other string) bool { return other == id }
	owner := epoch.Processes[thread.Process]
	owner.Threads = slices.DeleteFunc(owner.Threads, same)
	epoch.Ready = slices.DeleteFunc(epoch.Ready, same)
	delete(epoch.Threads, id)
}

func (epoch *Epoch) LiveThreads() int {
	live := 0

	for _, thread := range epoch.Threads {
		if thread.State != values.Terminated {
			live++
		}
	}

	return live
}

func (epoch *Epoch) ordinaryThreads() int {
	return max(epoch.Capacity.Threads-epoch.Capacity.ControlThreads, 0)
}
