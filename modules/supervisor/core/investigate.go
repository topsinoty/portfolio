package core

import (
	"cmp"
	"errors"

	"topsinoty.com/modules/contracts/values"
)

const (
	RestartLimit = 3
	recordLimit  = 16
)

func (supervisor *Supervisor) Investigate() error {
	caller, err := supervisor.processes.Caller()

	if err != nil {
		return err
	}

	refused := supervisor.unrecorded
	supervisor.unrecorded = nil

	var failed error

	for _, kept := range refused {
		failed = cmp.Or(failed, supervisor.record(kept))
	}

	for _, expired := range supervisor.takeExpired(caller.Tick) {
		found := report{finding: supervisor.recoverTarget(expired)}
		failed = cmp.Or(failed, supervisor.record(found))
	}

	return failed
}

func (supervisor *Supervisor) takeExpired(tick uint64) []watch {
	var expired, waiting []watch

	for _, made := range supervisor.watches {
		if made.deadline <= tick {
			expired = append(expired, made)
		} else {
			waiting = append(waiting, made)
		}
	}

	supervisor.watches = waiting

	return expired
}

func (supervisor *Supervisor) recoverTarget(expired watch) Finding {
	finding := Finding{Target: expired.target}
	finding.State, finding.Uninspected = supervisor.processes.State(expired.target)

	if finding.Uninspected != nil {
		return finding
	}

	finding.StopRequested = true

	if finding.State != values.Terminated {
		finding.StopRequested = supervisor.isolateAndKill(expired.target) == nil
	}

	finding.End, finding.Unconfirmed = supervisor.processes.ConfirmEnd(expired.target)

	if finding.Unconfirmed != nil {
		return finding
	}

	if expired.role != nil {
		finding.Restart = supervisor.restart(*expired.role)
	}

	return finding
}

func (supervisor *Supervisor) isolateAndKill(target string) error {
	if err := supervisor.processes.Suspend(target); err != nil {
		return err
	}

	return supervisor.processes.Kill(target)
}

func (supervisor *Supervisor) restart(role values.Contract) Restart {
	if supervisor.restarts[role] >= RestartLimit {
		return Restart{Role: &role, LimitReached: true}
	}

	instance, err := supervisor.roles.Start(role)

	if !hadNoEffect(err) {
		supervisor.restarts[role]++
	}

	return Restart{Role: &role, Instance: instance, Failure: err}
}

func (supervisor *Supervisor) record(made report) error {
	err := supervisor.journal.Record(made.finding)
	made.attempts++

	if hadNoEffect(err) && made.attempts < recordLimit {
		supervisor.unrecorded = append(supervisor.unrecorded, made)
	}

	return err
}

func hadNoEffect(err error) bool {
	_, refused := errors.AsType[values.Reason](err)

	return refused || errors.Is(err, values.Cancelled)
}
