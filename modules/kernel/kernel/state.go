package kernel

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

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
	return epoch.setSuspended(caller, target, "Suspend", true)
}

func (epoch *Epoch) Resume(caller Caller, target string) error {
	return epoch.setSuspended(caller, target, "Resume", false)
}

func (epoch *Epoch) setSuspended(caller Caller, target, action string, suspended bool) error {
	owner := target
	thread, single := epoch.Threads[target]

	if single {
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

	if single {
		thread.Suspended = suspended
	} else {
		epoch.Processes[target].Suspended = suspended
	}

	epoch.updateReadiness()

	return nil
}

func (epoch *Epoch) waitOn(thread string) {
	epoch.Threads[thread].Waiting = true
	epoch.updateReadiness()
}

func (epoch *Epoch) updateReadiness() {
	occupied := map[string]bool{}

	for _, call := range epoch.Calls {
		if call.Delivered {
			occupied[call.Provider] = true
		}
	}

	for id, process := range epoch.Processes {
		if !process.Serving && process.End == nil {
			occupied[id] = true
		}
	}

	next := map[string]string{}

	for _, id := range epoch.callsInOrder() {
		provider := epoch.Calls[id].Provider

		if next[provider] == "" && !occupied[provider] {
			next[provider] = id
		}
	}

	for _, id := range slices.SortedFunc(maps.Keys(epoch.Threads), inOrder) {
		thread := epoch.Threads[id]

		if thread.State == values.Terminated || thread.State == values.Running {
			continue
		}

		owner := epoch.Processes[thread.Process]
		call, called := epoch.Calls[thread.Call]

		switch {
		case thread.Suspended || owner.Suspended:
			thread.State = values.Suspended

		case thread.Waiting || called && !call.Delivered && next[call.Provider] != thread.Call:
			thread.State = values.Waiting

		default:
			thread.State = values.Ready
		}

		if thread.State == values.Ready && !slices.Contains(epoch.Ready, id) {
			epoch.Ready = append(epoch.Ready, id)
		}
	}
}
