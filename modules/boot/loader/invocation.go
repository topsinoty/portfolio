package loader

import (
	"encoding/json"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

const Program = "os.program#Program"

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
		Program string `json:"program" validate:"required"`
	}

	if json.Unmarshal(payload, &given) != nil || input.Validate.Struct(given) != nil {
		return Instance{}, values.Rejected(values.Invalid)
	}

	module, failure := loader.named(given.Program)

	if failure.Failed {
		return Instance{}, failure
	}

	return loader.build(module, map[string]bool{}, kernel)
}
