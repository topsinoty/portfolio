package loader

import (
	"errors"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type origin uint8

const (
	asProvider origin = iota
	forCall
	byLaunch
	asWindow
)

type unpublishedProcess struct {
	*instance
	origin     origin
	owner      string
	calls      []string
	outcome    []byte
	unfinished bool
	reported   bool
	resultSent bool
}

type Report struct {
	Module  string
	Exports []values.Contract
	Faulted bool
}

type unpublished struct {
	kernel    Kernel
	processes []*unpublishedProcess
	reports   []Report
}

func (unpublished *unpublished) add(started *unpublishedProcess) {
	unpublished.processes = append(unpublished.processes, started)
}

func (unpublished *unpublished) ownedBy(caller, process string) (*unpublishedProcess, error) {
	for _, found := range unpublished.processes {
		if found.process == process && found.hasOwner() && found.owner == caller && !unpublished.hasEnded(found) {
			return found, nil
		}
	}

	return nil, values.Missing
}

func (found *unpublishedProcess) hasOwner() bool {
	return found.origin == byLaunch || found.origin == asWindow
}

func (unpublished *unpublished) hasEnded(found *unpublishedProcess) bool {
	_, over := hasEnded(unpublished.kernel, found.process)

	return over
}

func (unpublished *unpublished) send(receiver *unpublishedProcess, request values.Request) error {
	call, err := unpublished.kernel.Invoke(receiver.process, request)

	if err != nil {
		return err
	}

	receiver.calls = append(receiver.calls, call)

	return nil
}

func (unpublished *unpublished) collectOutcomes(found *unpublishedProcess) error {
	var (
		waiting []string
		refused error
	)

	for _, call := range found.calls {
		outcome, taken, err := unpublished.kernel.Take(call)
		refused = errors.Join(refused, err)

		switch {
		case !taken:
			waiting = append(waiting, call)
		case found.origin == byLaunch:
			found.outcome = outcome
		}
	}

	found.calls = waiting

	return refused
}

func (unpublished *unpublished) stop(found *unpublishedProcess) error {
	if unpublished.hasEnded(found) {
		return nil
	}

	refused := unpublished.collectOutcomes(found)
	found.unfinished = found.unfinished || !found.hasOwner() || len(found.calls) > 0

	return errors.Join(refused, unpublished.kernel.Kill(found.process), unpublished.collectOutcomes(found))
}

func (unpublished *unpublished) stopAll() error {
	var refused error

	for _, found := range unpublished.processes {
		refused = errors.Join(refused, unpublished.stop(found))
	}

	return refused
}

func (unpublished *unpublished) report(found *unpublishedProcess) {
	ended, over := hasEnded(unpublished.kernel, found.process)

	if !over || found.reported {
		return
	}

	found.reported = true
	faulted := ended.End == values.Faulted
	cutShort := found.unfinished || found.origin == forCall && ended.End == values.Killed

	if faulted || cutShort {
		unpublished.reports = append(unpublished.reports, Report{
			Module:  found.module,
			Exports: found.exports,
			Faulted: faulted,
		})
	}
}

func (unpublished *unpublished) takeReports() []Report {
	taken := unpublished.reports
	unpublished.reports = nil

	return taken
}

func (unpublished *unpublished) removeWhere(matches func(*unpublishedProcess) bool) (removed bool) {
	before := len(unpublished.processes)
	unpublished.processes = slices.DeleteFunc(unpublished.processes, matches)

	return len(unpublished.processes) < before
}
