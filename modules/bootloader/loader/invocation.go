package loader

import (
	"encoding/json"
	"slices"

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
	for _, process := range ordered(loader.Invocations) {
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

func (loader *Loader) named(name string) (string, values.Failure) {
	var matching []string
	for _, id := range ordered(loader.Staged) {
		manifest := loader.Staged[id].Manifest
		if manifest.Name == name && slices.ContainsFunc(manifest.Exports, func(found values.Contract) bool { return found.Service == Program }) {
			matching = append(matching, id)
		}
	}
	switch len(matching) {
	case 0:
		return "", values.Rejected(values.Missing)
	case 1:
		return matching[0], values.Failure{}
	}
	return "", values.Rejected(values.Conflict)
}

func (loader *Loader) invocation(payload []byte, kernel Kernel) (Instance, values.Failure) {
	var given struct {
		Program string `json:"program"`
	}
	if json.Unmarshal(payload, &given) != nil || given.Program == "" {
		return Instance{}, values.Rejected(values.Invalid)
	}
	module, failure := loader.named(given.Program)
	if failure.Failed {
		return Instance{}, failure
	}
	return loader.build(module, map[string]bool{}, kernel)
}
