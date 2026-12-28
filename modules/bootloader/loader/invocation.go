package loader

import (
	"encoding/json"
	"slices"

	"topsinoty.com/modules/bootloader/kernel"
)

const Program = "os.program#Program"

func (loader *Loader) Invoke(epoch *kernel.Epoch, platform kernel.Platform) ([]string, kernel.Failure) {
	var faulted []string
	for _, call := range ordered(loader.Invocations) {
		if _, live := epoch.Calls[call]; live {
			continue
		}
		process := loader.Invocations[call]
		delete(loader.Invocations, call)
		found, known := epoch.Processes[process]
		switch {
		case !known:
		case found.End == nil:
			if failure := epoch.Kill(kernel.Loader, process, platform); failure.Failed {
				return faulted, failure
			}
		case found.End.End == kernel.Faulted:
			faulted = append(faulted, found.Module)
		}
	}
	for _, pending := range epoch.Unbound() {
		process, failure := loader.invocation(pending.Payload, epoch, platform)
		if failure.Failed {
			if refused := epoch.Refuse(pending.Call, failure, platform); refused.Failed {
				return faulted, refused
			}
			continue
		}
		if failure := epoch.Bind(kernel.Loader, pending.Call, process, platform); failure.Failed {
			if killed := epoch.Kill(kernel.Loader, process, platform); killed.Failed {
				return faulted, killed
			}
			if refused := epoch.Refuse(pending.Call, failure, platform); refused.Failed {
				return faulted, refused
			}
			continue
		}
		loader.Invocations[pending.Call] = process
	}
	return faulted, kernel.Failure{}
}

func (loader *Loader) named(name string) (string, kernel.Failure) {
	var matching []string
	for _, id := range ordered(loader.Staged) {
		manifest := loader.Staged[id].Manifest
		if manifest.Name == name && slices.ContainsFunc(manifest.Exports, func(found kernel.Contract) bool { return found.Service == Program }) {
			matching = append(matching, id)
		}
	}
	switch len(matching) {
	case 0:
		return "", kernel.Rejected(kernel.Missing)
	case 1:
		return matching[0], kernel.Failure{}
	}
	return "", kernel.Rejected(kernel.Conflict)
}

func (loader *Loader) invocation(payload []byte, epoch *kernel.Epoch, platform kernel.Platform) (string, kernel.Failure) {
	var given struct {
		Program string `json:"program"`
	}
	if json.Unmarshal(payload, &given) != nil || given.Program == "" {
		return "", kernel.Rejected(kernel.Invalid)
	}
	module, failure := loader.named(given.Program)
	if failure.Failed {
		return "", failure
	}
	built, failure := loader.build(module, map[string]bool{}, epoch, platform)
	return built.Process, failure
}
