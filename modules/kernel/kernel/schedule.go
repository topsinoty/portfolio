package kernel

import (
	"errors"
	"slices"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

const patience = 16

type Turn struct {
	Idle bool
}

func (epoch *Epoch) run(budget uint64, platform Platform) (bool, error) {
	now, err := platform.Now()
	deadline := values.Saturating(now, budget)

	for err == nil && now < deadline && len(epoch.forLoader) == 0 {
		turn, stopped := epoch.Turn(platform)

		if stopped != nil || turn.Idle {
			return false, stopped
		}

		now, err = platform.Now()
	}

	return len(epoch.Ready) > 0 || len(epoch.forLoader) > 0, err
}

func (epoch *Epoch) Turn(platform Platform) (Turn, error) {
	if err := epoch.endRetired(platform); err != nil {
		return Turn{}, err
	}

	if len(epoch.Ready) == 0 {
		return Turn{Idle: true}, nil
	}

	thread := epoch.pick()
	found := epoch.Threads[thread]

	if found.State != values.Ready {
		return Turn{}, nil
	}

	found.State = values.Running
	found.Yielding = 0

	if record, recorded := epoch.Calls[found.Call]; recorded {
		record.Delivered = true
	}

	process := found.Process
	domain := epoch.Processes[process].Domain
	returned, err := platform.Dispatch(domain, thread, epoch.Capacity.Budget)

	found.State = values.Ready

	if returned.Cause == values.Expired {
		found.Yielding = patience
	}

	misplaced := returned.Code != nil && returned.Cause != values.Exit

	switch {
	case err != nil || returned.Cause == values.Fault || misplaced:
		return Turn{}, epoch.End(process, values.Faulted, platform)

	case returned.Cause == values.Trap:
		received, err := platform.Receive(domain, thread)

		if err != nil || input.Validate.Struct(received) != nil {
			return Turn{}, epoch.End(process, values.Faulted, platform)
		}

		err = epoch.Route(process, thread, received.Alias, received.Operation, received.Payload, platform)

		if err != nil {
			return Turn{}, err
		}

	case returned.Cause == values.Exit:
		if err := epoch.completeThread(thread, returned.Code, platform); err != nil {
			return Turn{}, err
		}
	}

	epoch.updateReadiness()

	return Turn{}, nil
}

func (epoch *Epoch) pick() string {
	first := slices.IndexFunc(epoch.Ready, func(id string) bool {
		return epoch.Threads[id].Yielding == 0
	})

	at := max(first, 0)
	picked := epoch.Ready[at]
	epoch.Ready = slices.Delete(epoch.Ready, at, at+1)

	for _, id := range epoch.Ready {
		if passed := epoch.Threads[id]; passed.Yielding > 0 {
			passed.Yielding--
		}
	}

	return picked
}

func (epoch *Epoch) completeThread(thread string, code *int32, platform Platform) error {
	found := epoch.Threads[thread]
	process := found.Process
	owner := epoch.Processes[process]

	if code != nil {
		owner.LastCode = code
	}

	if owner.Threads[0] == thread {
		found.Waiting = true
		owner.Serving = true
	} else if found.Call == "" {
		found.State = values.Terminated
	}

	call := found.Call
	record, recorded := epoch.Calls[call]

	if !recorded {
		return nil
	}

	result, err := platform.Receive(owner.Domain, thread)

	if err != nil {
		return epoch.End(process, values.Faulted, platform)
	}

	epoch.closeCall(call)

	if _, isOutcome, _ := values.Parse(result.Payload); !isOutcome {
		return errors.Join(
			epoch.reply(call, record, values.Encoded(values.Failed), platform),
			epoch.End(process, values.Faulted, platform),
		)
	}

	return epoch.reply(call, record, result.Payload, platform)
}
