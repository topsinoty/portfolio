package kernel

import "slices"

type Turn struct {
	Idle     bool
	Delivery *Delivery
}

func (epoch *Epoch) settle() {
	serving := map[string]bool{}
	for _, call := range epoch.Calls {
		if call.Delivered {
			serving[call.Provider] = true
		}
	}
	for id, process := range epoch.Processes {
		if !process.Serving && process.End == nil {
			serving[id] = true
		}
	}
	for _, id := range ordered(epoch.Threads) {
		thread := epoch.Threads[id]
		if thread.State == Terminated || thread.State == Running {
			continue
		}
		owner, known := epoch.Processes[thread.Process]
		queued, called := epoch.Calls[thread.Call]
		switch {
		case thread.Suspended || known && owner.Suspended:
			thread.State = Suspended
		case thread.Waiting || called && !queued.Delivered && serving[queued.Provider]:
			thread.State = Waiting
		default:
			thread.State = Ready
		}
		if thread.State == Ready && !slices.Contains(epoch.Ready, id) {
			epoch.Ready = append(epoch.Ready, id)
		}
	}
}

func (epoch *Epoch) release(thread string) {
	if found, known := epoch.Threads[thread]; known {
		found.Suspended = false
	}
	epoch.settle()
}

func (epoch *Epoch) domain(process string) string {
	if owner, known := epoch.Processes[process]; known {
		return owner.Domain
	}
	return ""
}

func (epoch *Epoch) Turn(platform Platform) (Turn, Failure) {
	if len(epoch.Ready) == 0 {
		return Turn{Idle: true}, Failure{}
	}
	thread := epoch.Ready[0]
	epoch.Ready = epoch.Ready[1:]
	found, known := epoch.Threads[thread]
	if !known || found.State != Ready {
		return Turn{}, Failure{}
	}
	found.State = Running
	process, call := found.Process, found.Call
	if record, recorded := epoch.Calls[call]; recorded {
		record.Delivered = true
	}
	domain := epoch.domain(process)
	returned, failure := platform.Dispatch(domain, thread, epoch.Capacity.Budget)
	found.State = Ready
	switch {
	case failure.Failed || returned.Cause == Fault || returned.Code != nil && returned.Cause != Exit:
		return Turn{}, epoch.End(process, Faulted, platform)
	case returned.Cause == Trap:
		received, failure := platform.Receive(domain, thread)
		if failure.Failed {
			return Turn{}, failure
		}
		if received.Alias == "" || received.Operation == "" {
			return Turn{}, epoch.End(process, Faulted, platform)
		}
		turn, failure := epoch.Route(process, thread, received.Alias, received.Operation, received.Payload, platform)
		if failure.Failed || turn.Delivery != nil {
			return turn, failure
		}
	case returned.Cause == Exit:
		if failure := epoch.exited(process, thread, returned.Code, call, platform); failure.Failed {
			return Turn{}, failure
		}
	}
	epoch.settle()
	return Turn{}, Failure{}
}

func (epoch *Epoch) exited(process, thread string, code *int32, call string, platform Platform) Failure {
	owner, known := epoch.Processes[process]
	initial := known && len(owner.Threads) > 0 && owner.Threads[0] == thread
	if known && code != nil {
		owner.LastCode = code
	}
	if found, live := epoch.Threads[thread]; live {
		if initial {
			found.Waiting = true
			owner.Serving = true
		} else {
			found.State = Terminated
		}
	}
	record, recorded := epoch.Calls[call]
	if !recorded {
		return Failure{}
	}
	delete(epoch.Calls, call)
	received, failure := platform.Receive(epoch.domain(process), thread)
	result := received.Payload
	if failure.Failed {
		result = Encoded(failure)
	}
	if _, _, isOutcome := parse(result); !isOutcome {
		if failure := epoch.reply(call, record, Encoded(Interrupted(Failed)), platform); failure.Failed {
			return failure
		}
		return epoch.End(process, Faulted, platform)
	}
	return epoch.reply(call, record, result, platform)
}
