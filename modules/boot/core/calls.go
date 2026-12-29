package core

import (
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
)

var noInput = []byte("{}")

func (live *epoch) call(role values.Contract, operation string, input []byte) ([]byte, error) {
	now, err := live.system.Now()

	if err != nil {
		return nil, err
	}

	deadline, err := values.Deadline(now, live.clock.TransitionTicks)

	if err != nil {
		return nil, err
	}

	instance, err := live.loader.Require(role)

	if err != nil {
		return nil, err
	}

	process, err := live.loader.Locate(instance)

	if err != nil {
		return nil, err
	}

	call, err := live.system.Invoke(process, loader.Request{
		Service:   role.Service,
		Operation: operation,
		Payload:   input,
	})

	if err != nil {
		return nil, err
	}

	return live.awaitOutcome(call, deadline)
}

func (live *epoch) awaitOutcome(call string, deadline uint64) ([]byte, error) {
	for {
		outcome, taken, err := live.system.Take(call)

		if err != nil {
			return nil, err
		}

		if taken {
			return values.Decode(outcome)
		}

		now, err := live.system.Now()

		if err != nil {
			return nil, err
		}

		if now >= deadline {
			err = live.system.Abandon(call)
		} else {
			_, err = live.run(live.clock.InterruptTicks)
		}

		if err != nil {
			return nil, err
		}
	}
}
