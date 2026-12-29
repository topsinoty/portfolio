package loader

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

type process struct {
	kernel       Kernel
	id           string
	thread       string
	module       string
	exports      []values.Contract
	dependencies []dependency
	calls        []string
	outcome      []byte
	unfinished   bool
}

type dependency struct {
	instance string
	required bool
}

func (process *process) uses(instance string) bool {
	return slices.ContainsFunc(process.dependencies, func(found dependency) bool { return found.instance == instance })
}

func (process *process) requires(instance string) bool {
	return slices.Contains(process.dependencies, dependency{instance: instance, required: true})
}

func (process *process) follow(old, successor string) {
	for index := range process.dependencies {
		if process.dependencies[index].instance == old {
			process.dependencies[index].instance = successor
		}
	}
}

func (process *process) ended() bool {
	_, over := endOf(process.kernel, process.id)

	return over
}

func (process *process) acceptsCalls() bool {
	state, err := process.kernel.Inspect(process.thread)

	return err == nil && state == Waiting
}

func (process *process) send(request Request) error {
	call, err := process.kernel.Invoke(process.id, request)

	if err != nil {
		return err
	}

	process.calls = append(process.calls, call)

	return nil
}

func (process *process) collectOutcomes() error {
	var (
		waiting []string
		refused error
	)

	for _, call := range process.calls {
		outcome, taken, err := process.kernel.Take(call)
		refused = errors.Join(refused, err)

		if taken {
			process.outcome = outcome
		} else {
			waiting = append(waiting, call)
		}
	}

	process.calls = waiting

	return refused
}

func (process *process) stop() error {
	if process.ended() {
		return nil
	}

	refused := process.collectOutcomes()
	process.unfinished = process.unfinished || len(process.calls) > 0

	return errors.Join(refused, process.kernel.Kill(process.id), process.collectOutcomes())
}

func (process *process) cutShort() error {
	if process.ended() {
		return nil
	}

	process.unfinished = true

	return process.stop()
}

func endOf(kernel Kernel, process string) (ended Ended, over bool) {
	ended, err := kernel.Wait(process)

	return ended, !errors.Is(err, values.Busy)
}
