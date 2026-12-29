package core

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

var noArguments = []byte("{}")

func (epoch *Epoch) Stage(staged values.Staged) {
	epoch.staged[staged.Module] = staged
}

func (epoch *Epoch) Spawn(module string) (process, thread string, err error) {
	staged, known := epoch.staged[module]

	if !known {
		return "", "", values.Missing
	}

	if err := epoch.processes.requireThreadCapacity(); err != nil {
		return "", "", err
	}

	domain, err := epoch.platform.Prepare(staged.Profile, staged.Image)

	if err != nil {
		return "", "", err
	}

	process = epoch.identities.next("process")
	thread = epoch.identities.next("thread")

	epoch.processes.add(process, thread, domain, staged)
	epoch.turns.join(thread)

	return process, thread, nil
}

func (epoch *Epoch) ForkThread(process, entry string) (string, error) {
	return epoch.fork(process, entry, noArguments)
}

func (epoch *Epoch) fork(process, entry string, payload []byte) (string, error) {
	if entry == "" {
		return "", values.Invalid
	}

	owner, err := epoch.processes.findLive(process)

	if err != nil {
		return "", err
	}

	if err := epoch.processes.requireThreadCapacityIn(process); err != nil {
		return "", err
	}

	thread := epoch.identities.next("thread")

	if err := epoch.platform.Enter(owner.domain, thread, entry, payload); err != nil {
		if refused := epoch.end(process, values.Ended{End: values.Faulted}); refused != nil {
			return "", refused
		}

		return "", values.Closed
	}

	epoch.processes.addThread(process, thread)
	epoch.turns.join(thread)

	return thread, nil
}

func (epoch *Epoch) Suspend(target string) error {
	return epoch.processes.setSuspended(target, true)
}

func (epoch *Epoch) Resume(target string) error {
	return epoch.processes.setSuspended(target, false)
}

func (epoch *Epoch) Inspect(target string) (values.State, error) {
	state, err := epoch.threadState(target)

	if errors.Is(err, values.Missing) {
		return epoch.processes.state(target)
	}

	return state, err
}

func (epoch *Epoch) Wait(process string) (values.Ended, error) {
	found, err := epoch.processes.find(process)

	if err != nil {
		return values.Ended{}, err
	}

	if found.ended == nil {
		return values.Ended{}, values.Busy
	}

	return *found.ended, nil
}

func (epoch *Epoch) Kill(process string) error {
	if _, err := epoch.processes.findLive(process); err != nil {
		return err
	}

	return epoch.end(process, values.Ended{End: values.Killed})
}

func (epoch *Epoch) end(process string, ended values.Ended) error {
	ending, err := epoch.processes.findLive(process)

	if err != nil {
		return nil
	}

	epoch.processes.end(process, ended)
	epoch.turns.leave(ending.threadIDs...)
	epoch.leases.removeAllOf(process)
	epoch.rights.removeAllOf(process)
	epoch.routes.removeAllOf(process)
	epoch.routes.redirect(process, values.AbsentProvider)

	return errors.Join(
		epoch.withdrawCallsOf(process),
		epoch.failCallsTo(process),
		epoch.platform.Discard(ending.domain),
	)
}

func (epoch *Epoch) endRetired() error {
	var refused error

	for _, process := range epoch.processes.retired() {
		if !epoch.calls.owesAnswer(process) {
			refused = errors.Join(refused, epoch.end(process, values.Ended{End: values.Killed}))
		}
	}

	return refused
}
