package loader

import (
	"encoding/json"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

const Program = "os.program#Program"

type Launched struct {
	Process string
	Module  string
	Outcome []byte
	call    string
}

func (manifest Manifest) runs() bool {
	return slices.ContainsFunc(manifest.Exports, func(found values.Contract) bool {
		return found.Service == Program
	})
}

func (loader *Loader) named(name string) (string, values.Failure) {
	var matching []string

	for _, id := range slices.Sorted(maps.Keys(loader.Staged)) {
		manifest := loader.Staged[id].Manifest

		if manifest.Name == name && manifest.runs() {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (loader *Loader) invocation(payload []byte, kernel Kernel) (Instance, values.Failure) {
	var given struct {
		Program string `json:"program"`
	}

	if json.Unmarshal(payload, &given) != nil {
		return Instance{}, values.Rejected(values.Invalid)
	}

	module, failure := loader.named(given.Program)

	if failure.Failed {
		return Instance{}, failure
	}

	return loader.build(module, map[string]bool{}, kernel)
}

func (loader *Loader) Run(asked values.Asked, kernel Kernel) values.Failure {
	program, failure := loader.invocation(asked.Payload, kernel)

	if failure.Failed {
		return failure
	}

	if failure := kernel.Forward(asked.Call, program.Process); failure.Failed {
		if killed := kernel.Kill(program.Process); killed.Failed {
			return killed
		}

		return failure
	}

	loader.Invocations[program.Process] = program.Module

	return values.Failure{}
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

func (loader *Loader) Faulted(kernel Kernel) []string {
	var faulted []string

	for _, process := range slices.Sorted(maps.Keys(loader.Invocations)) {
		found, over := ended(process, kernel)

		if !over {
			continue
		}

		if found.End == values.Faulted {
			faulted = append(faulted, loader.Invocations[process])
		}

		delete(loader.Invocations, process)
	}

	return faulted
}
