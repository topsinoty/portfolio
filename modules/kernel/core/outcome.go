package core

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) completeThread(owner process, thread string, code *int32) error {
	answered, handling := epoch.calls.handledBy(thread)

	if !handling {
		if finished := epoch.processes.returnThread(thread); finished {
			epoch.turns.leave(thread)
		}

		return nil
	}

	outcome, err := epoch.platform.Result(owner.domain, thread)

	if err != nil {
		return epoch.end(owner.id, values.Ended{End: values.Faulted})
	}

	epoch.closeCall(answered.id)

	if _, isOutcome, _ := values.Parse(outcome); !isOutcome {
		return errors.Join(
			epoch.reply(answered, values.Encoded(values.Failed)),
			epoch.end(owner.id, values.Ended{End: values.Faulted}),
		)
	}

	refused := epoch.reply(answered, outcome)

	if answered.forwarded {
		return errors.Join(refused, epoch.end(owner.id, values.Ended{End: values.Exited, Code: code}))
	}

	return refused
}

func (epoch *Epoch) Take(id string) ([]byte, bool) {
	return epoch.calls.takeOutcome(id)
}

func (epoch *Epoch) Abandon(id string) error {
	_, _ = epoch.calls.takeOutcome(id)

	given, open := epoch.calls.find(id)

	if !open || given.abandoned {
		return values.Timeout
	}

	if given.delivered && !given.forwarded {
		epoch.calls.markAbandoned(id)

		return values.Unknown
	}

	epoch.giveUp(given)

	if given.delivered {
		return values.Unknown
	}

	return values.Cancelled
}

func (epoch *Epoch) giveUp(given call) bool {
	open := epoch.closeCall(given.id)

	if open && given.forwarded {
		epoch.processes.retire(given.provider)
	}

	return open
}

func (epoch *Epoch) closeCall(id string) bool {
	closed, open := epoch.calls.remove(id)

	if open && closed.handler != "" {
		epoch.processes.removeThread(closed.handler)
		epoch.turns.leave(closed.handler)
	}

	return open
}

func (epoch *Epoch) closeQueuedCalls(consumer string, matching func(call) bool) error {
	var refused error

	for _, queued := range epoch.calls.madeBy(consumer) {
		if !queued.delivered && matching(queued) && epoch.giveUp(queued) {
			refused = errors.Join(refused, epoch.reply(queued, values.Encoded(values.Closed)))
		}
	}

	return refused
}

func (epoch *Epoch) withdrawCallsOf(consumer string) error {
	var refused error

	for _, made := range epoch.calls.madeBy(consumer) {
		if made.delivered && !made.forwarded || !epoch.closeCall(made.id) {
			continue
		}

		if made.forwarded {
			refused = errors.Join(refused, epoch.end(made.provider, values.Ended{End: values.Killed}))
		}
	}

	return refused
}

func (epoch *Epoch) failCallsTo(provider string) error {
	var refused error

	for _, unanswered := range epoch.calls.madeTo(provider) {
		if !epoch.closeCall(unanswered.id) {
			continue
		}

		var reason error = values.Closed

		if unanswered.delivered {
			reason = values.Unknown
		}

		refused = errors.Join(refused, epoch.reply(unanswered, values.Encoded(reason)))
	}

	return refused
}

func (epoch *Epoch) reply(answered call, outcome []byte) error {
	if answered.abandoned {
		return nil
	}

	if answered.consumer == bootloader {
		epoch.calls.keepOutcome(answered.id, outcome)
		return nil
	}

	return epoch.wake(answered.callerThread, outcome)
}

func (epoch *Epoch) wake(thread string, outcome []byte) error {
	if state, err := epoch.processes.threadState(thread); err != nil || state == values.Terminated {
		return nil
	}

	owner := epoch.processes.ownerOf(thread)
	epoch.processes.setWaiting(thread, false)

	if err := epoch.platform.Answer(owner.domain, thread, outcome); err != nil {
		return epoch.end(owner.id, values.Ended{End: values.Faulted})
	}

	return nil
}
