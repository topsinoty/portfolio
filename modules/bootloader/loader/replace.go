package loader

import (
	"maps"
	"slices"

	"topsinoty.com/modules/bootloader/kernel"
)

type choice struct {
	role     kernel.Contract
	previous string
}

type Replacement struct {
	Old       string
	Candidate Instance
	Waiter    string
	Deadline  uint64
	choices   []choice
}

type Settled struct {
	Waiter      string
	Replacement string
	Failure     kernel.Failure
}

func exportSet(contracts []kernel.Contract) map[kernel.Contract]bool {
	set := map[kernel.Contract]bool{}
	for _, contract := range contracts {
		set[contract] = true
	}
	return set
}

func (loader *Loader) Replace(instance string, artifact []byte, waiter string, deadline uint64, epoch *kernel.Epoch, platform kernel.Platform) kernel.Failure {
	old, known := loader.Instances[instance]
	if !known {
		return kernel.Rejected(kernel.Missing)
	}
	exclusive := false
	for _, lease := range epoch.Leases {
		exclusive = exclusive || lease.Process == old.Process && lease.Resource != kernel.Memory
	}
	if exclusive || slices.ContainsFunc(loader.Replacing, func(found Replacement) bool { return found.Old == instance }) {
		return kernel.Rejected(kernel.Busy)
	}
	module, failure := loader.Load(artifact)
	if failure.Failed {
		return failure
	}
	exports := exportSet(loader.Staged[module].Manifest.Exports)
	if !maps.Equal(exports, exportSet(old.Exports)) {
		return kernel.Rejected(kernel.Invalid)
	}
	var choices []choice
	for role := range exports {
		choices = append(choices, choice{role: role, previous: loader.Choices[role]})
		loader.Choices[role] = module
	}
	candidate, failure := loader.build(module, map[string]bool{}, epoch, platform)
	if failure.Failed {
		loader.restore(choices)
		return failure
	}
	loader.Replacing = append(loader.Replacing, Replacement{Old: instance, Candidate: candidate, Waiter: waiter, Deadline: deadline, choices: choices})
	return kernel.Failure{}
}

func (loader *Loader) restore(choices []choice) {
	for _, chosen := range choices {
		if chosen.previous == "" {
			delete(loader.Choices, chosen.role)
		} else {
			loader.Choices[chosen.role] = chosen.previous
		}
	}
}

func (loader *Loader) Settle(now uint64, epoch *kernel.Epoch, platform kernel.Platform) ([]Settled, kernel.Failure) {
	var settled []Settled
	pending := loader.Replacing
	loader.Replacing = []Replacement{}
	for _, waiting := range pending {
		process := waiting.Candidate.Process
		found, known := epoch.Processes[process]
		result := Settled{Waiter: waiting.Waiter}
		switch {
		case !known || found.End != nil:
			result.Failure = kernel.Interrupted(kernel.Failed)
		case serving(process, epoch):
			result.Replacement, result.Failure = loader.cutOver(waiting.Old, waiting.Candidate, epoch)
		case now > waiting.Deadline:
			if failure := epoch.Kill(kernel.Loader, process, platform); failure.Failed {
				return settled, failure
			}
			result.Failure = kernel.Rejected(kernel.Timeout)
		default:
			loader.Replacing = append(loader.Replacing, waiting)
			continue
		}
		if result.Failure.Failed {
			loader.restore(waiting.choices)
		}
		settled = append(settled, result)
	}
	draining := slices.DeleteFunc(ordered(loader.Retired), func(old string) bool {
		return slices.ContainsFunc(slices.Collect(maps.Values(epoch.Calls)), func(call *kernel.Call) bool { return call.Provider == old })
	})
	for _, old := range draining {
		delete(loader.Retired, old)
		if found, known := epoch.Processes[old]; known && found.End == nil {
			if failure := epoch.Kill(kernel.Loader, old, platform); failure.Failed {
				return settled, failure
			}
		}
	}
	return settled, kernel.Failure{}
}

func (loader *Loader) cutOver(old string, candidate Instance, epoch *kernel.Epoch) (string, kernel.Failure) {
	previous, known := loader.Instances[old]
	if !known {
		return "", kernel.Rejected(kernel.Missing)
	}
	delete(loader.Instances, old)
	if failure := epoch.Retarget(kernel.Loader, previous.Process, candidate.Process); failure.Failed {
		return "", failure
	}
	id := loader.fresh(epoch.ID)
	for _, instance := range loader.Instances {
		for _, providers := range [][]string{instance.Providers, instance.Required} {
			for index, provider := range providers {
				if provider == old {
					providers[index] = id
				}
			}
		}
	}
	loader.Instances[id] = &candidate
	loader.Retired[previous.Process] = true
	return id, kernel.Failure{}
}
