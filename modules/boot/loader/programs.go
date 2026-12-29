package loader

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

const programService = "os.program#Program"

type programs struct {
	kernel   Kernel
	called   []*process
	launched []*launched
}

type launched struct {
	*process
	launcher  string
	reported  bool
	delivered bool
}

func (programs *programs) forward(call string, started *process) error {
	if err := programs.kernel.Forward(call, started.id); err != nil {
		return errors.Join(programs.kernel.Kill(started.id), err)
	}

	programs.called = append(programs.called, started)

	return nil
}

func (programs *programs) launch(launcher string, started *process, arguments []byte) error {
	request := Request{Service: programService, Operation: "Run", Payload: arguments}

	if err := started.send(request); err != nil {
		return errors.Join(programs.kernel.Kill(started.id), err)
	}

	programs.launched = append(programs.launched, &launched{process: started, launcher: launcher})

	return nil
}

func (programs *programs) launchedBy(caller, id string) (*launched, error) {
	for _, found := range programs.launched {
		if found.id == id && found.launcher == caller && !found.ended() {
			return found, nil
		}
	}

	return nil, values.Missing
}

func (programs *programs) reapCalled(reports *reports) (removed bool) {
	var running []*process

	for _, found := range programs.called {
		ended, over := endOf(programs.kernel, found.id)

		if over {
			reports.add(found, found.unfinished || ended.End == Killed)
		} else {
			running = append(running, found)
		}
	}

	removed = len(running) < len(programs.called)
	programs.called = running

	return removed
}

func (programs *programs) reapLaunched(reports *reports) error {
	var refused error

	for _, found := range programs.launched {
		refused = errors.Join(refused, found.collectOutcomes())

		if _, orphaned := endOf(programs.kernel, found.launcher); orphaned || found.outcome != nil {
			refused = errors.Join(refused, found.stop())
		}

		if found.ended() && !found.reported {
			found.reported = true

			reports.add(found.process, found.unfinished)
		}
	}

	return refused
}

func (programs *programs) deliverResults(send func(*launched) error) (moved bool) {
	for _, found := range programs.launched {
		if found.outcome != nil && !found.delivered {
			found.delivered = !errors.Is(send(found), values.Exhausted)
			moved = moved || found.delivered
		}
	}

	before := len(programs.launched)

	programs.launched = slices.DeleteFunc(programs.launched, func(found *launched) bool {
		return found.ended() && (found.outcome == nil || found.delivered)
	})

	return moved || len(programs.launched) < before
}

func (programs *programs) stopAll() error {
	var refused error

	for _, found := range programs.called {
		refused = errors.Join(refused, found.cutShort())
	}

	for _, found := range programs.launched {
		refused = errors.Join(refused, found.stop())
	}

	return refused
}

func (programs *programs) processes() []*process {
	running := slices.Clone(programs.called)

	for _, found := range programs.launched {
		running = append(running, found.process)
	}

	return running
}
