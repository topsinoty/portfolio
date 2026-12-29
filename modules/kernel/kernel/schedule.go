package kernel

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

const patience = 16

type Turn struct {
	Idle bool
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

	for _, id := range slices.Sorted(maps.Keys(epoch.Threads)) {
		thread := epoch.Threads[id]

		if thread.State == values.Terminated || thread.State == values.Running {
			continue
		}

		owner, known := epoch.Processes[thread.Process]

		queued, called := epoch.Calls[thread.Call]

		switch {
		case thread.Suspended || known && owner.Suspended:
			thread.State = values.Suspended
		case thread.Waiting || called && !queued.Delivered && serving[queued.Provider]:
			thread.State = values.Waiting
		default:
			thread.State = values.Ready
		}

		if thread.State == values.Ready && !slices.Contains(epoch.Ready, id) {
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

func (epoch *Epoch) pick() string {
	first := slices.IndexFunc(epoch.Ready, func(id string) bool {
		found, known := epoch.Threads[id]

		return !known || found.Yielding == 0
	})

	at := max(first, 0)
	picked := epoch.Ready[at]
	epoch.Ready = slices.Delete(epoch.Ready, at, at+1)

	for _, id := range epoch.Ready {
		if passed, known := epoch.Threads[id]; known && passed.Yielding > 0 {
			passed.Yielding--
		}
	}

	return picked
}

func (epoch *Epoch) Turn(platform Platform) (Turn, values.Failure) {
	if failure := epoch.reap(platform); failure.Failed {
		return Turn{}, failure
	}

	if len(epoch.Ready) == 0 {
		return Turn{Idle: true}, values.Failure{}
	}

	thread := epoch.pick()

	found, known := epoch.Threads[thread]

	if !known || found.State != values.Ready {
		return Turn{}, values.Failure{}
	}

	found.State = values.Running
	found.Yielding = 0

	process := found.Process
	call := found.Call

	if record, recorded := epoch.Calls[call]; recorded {
		record.Delivered = true
	}

	domain := epoch.domain(process)
	returned, failure := platform.Dispatch(domain, thread, epoch.Capacity.Budget)

	found.State = values.Ready

	if returned.Cause == values.Expired {
		found.Yielding = patience
	}

	misplaced := returned.Code != nil && returned.Cause != values.Exit

	switch {
	case failure.Failed || returned.Cause == values.Fault || misplaced:
		return Turn{}, epoch.End(process, values.Faulted, platform)
	case returned.Cause == values.Trap:
		received, failure := platform.Receive(domain, thread)

		if failure.Failed || input.Validate.Struct(received) != nil {
			return Turn{}, epoch.End(process, values.Faulted, platform)
		}

		failure = epoch.Route(process, thread, received.Alias, received.Operation, received.Payload, platform)

		if failure.Failed {
			return Turn{}, failure
		}
	case returned.Cause == values.Exit:
		if failure := epoch.exited(process, thread, returned.Code, call, platform); failure.Failed {
			return Turn{}, failure
		}
	}

	epoch.settle()

	return Turn{}, values.Failure{}
}

func (epoch *Epoch) exited(
	process, thread string,
	code *int32,
	call string,
	platform Platform,
) values.Failure {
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
			found.State = values.Terminated
		}
	}

	record, recorded := epoch.Calls[call]

	if !recorded {
		return values.Failure{}
	}

	delete(epoch.Calls, call)
	received, failure := platform.Receive(epoch.domain(process), thread)

	result := received.Payload

	if failure.Failed {
		result = values.Encoded(failure)
	}

	if _, _, isOutcome := values.Parse(result); !isOutcome {
		broken := values.Encoded(values.Interrupted(values.Failed))

		if failure := epoch.reply(call, record, broken, platform); failure.Failed {
			return failure
		}

		return epoch.End(process, values.Faulted, platform)
	}

	return epoch.reply(call, record, result, platform)
}

func (epoch *Epoch) run(budget uint64, platform Platform) (bool, values.Failure) {
	now, failure := platform.Now()

	deadline := values.Saturating(now, budget)

	for !failure.Failed && now < deadline && len(epoch.asked) == 0 {
		turn, stopped := epoch.Turn(platform)

		if stopped.Failed || turn.Idle {
			return false, stopped
		}

		now, failure = platform.Now()
	}

	return len(epoch.Ready) > 0 || len(epoch.asked) > 0, failure
}
