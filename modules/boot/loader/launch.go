package loader

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Launched struct {
	Process string
	Module  string
	Outcome []byte
	call    string
}

func (loader *Loader) Launch(payload []byte, kernel Kernel) (string, values.Failure) {
	program, failure := loader.invocation(payload, kernel)

	if failure.Failed {
		return "", failure
	}

	call, failure := kernel.Invoke(
		program.Process,
		values.Request{
			Service:   Program,
			Operation: "Run",
			Payload:   payload,
		},
	)

	if failure.Failed {
		if killed := kernel.Kill(program.Process); killed.Failed {
			return "", killed
		}

		return "", failure
	}

	loader.Invocations[program.Process] = program.Module
	loader.Launches = append(loader.Launches, Launched{
		Process: program.Process,
		Module:  program.Module,
		call:    call,
	})

	return program.Process, values.Failure{}
}

func (loader *Loader) Cancel(process string, kernel Kernel) (string, values.Failure) {
	at := slices.IndexFunc(loader.Launches, func(found Launched) bool { return found.Process == process })

	if at < 0 {
		return "", values.Rejected(values.Missing)
	}

	if _, over := ended(process, kernel); over {
		return "", values.Rejected(values.Missing)
	}

	return loader.Launches[at].Module, kernel.Kill(process)
}

func (loader *Loader) Finished(kernel Kernel) ([]Launched, values.Failure) {
	var finished, running []Launched

	for _, found := range loader.Launches {
		outcome, taken, failure := kernel.Take(found.call)

		if failure.Failed {
			return finished, failure
		}

		if !taken {
			running = append(running, found)

			continue
		}

		if _, over := ended(found.Process, kernel); !over {
			if failure := kernel.Kill(found.Process); failure.Failed {
				return finished, failure
			}
		}

		found.Outcome = outcome
		finished = append(finished, found)
	}

	loader.Launches = running

	return finished, values.Failure{}
}
