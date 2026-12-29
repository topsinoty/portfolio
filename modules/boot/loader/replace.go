package loader

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type choice struct {
	role     values.Contract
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
	Failure     values.Failure
}

func exportSet(contracts []values.Contract) map[values.Contract]bool {
	set := map[values.Contract]bool{}

	for _, contract := range contracts {
		set[contract] = true
	}

	return set
}

func (loader *Loader) Replace(
	instance string,
	artifact []byte,
	waiter string,
	deadline uint64,
	kernel Kernel,
) values.Failure {
	old, known := loader.Instances[instance]

	if !known {
		return values.Rejected(values.Missing)
	}

	if slices.ContainsFunc(loader.Replacing, func(found Replacement) bool { return found.Old == instance }) {
		return values.Rejected(values.Busy)
	}

	module, failure := loader.Load(artifact)

	if failure.Failed {
		return failure
	}

	exports := exportSet(loader.Staged[module].Manifest.Exports)

	if !maps.Equal(exports, exportSet(old.Exports)) {
		return values.Rejected(values.Invalid)
	}

	var choices []choice

	for role := range exports {
		choices = append(choices, choice{role: role, previous: loader.Choices[role]})
		loader.Choices[role] = module
	}

	candidate, failure := loader.build(module, map[string]bool{}, kernel)

	if failure.Failed {
		loader.restore(choices)

		return failure
	}

	loader.Replacing = append(loader.Replacing, Replacement{
		Old:       instance,
		Candidate: candidate,
		Waiter:    waiter,
		Deadline:  deadline,
		choices:   choices,
	})

	return values.Failure{}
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

func (loader *Loader) Settle(now uint64, kernel Kernel) ([]Settled, values.Failure) {
	var settled []Settled

	pending := loader.Replacing
	loader.Replacing = []Replacement{}

	for _, waiting := range pending {
		process := waiting.Candidate.Process
		_, over := ended(process, kernel)

		result := Settled{Waiter: waiting.Waiter}

		switch {
		case over:
			result.Failure = values.Interrupted(values.Failed)
		case serving(waiting.Candidate.Thread, kernel):
			result.Replacement, result.Failure = loader.cutOver(waiting.Old, waiting.Candidate, kernel)
		case now > waiting.Deadline:
			result.Failure = values.Rejected(values.Timeout)
		default:
			loader.Replacing = append(loader.Replacing, waiting)

			continue
		}

		if result.Failure.Failed {
			if !over {
				if failure := kernel.Kill(process); failure.Failed {
					return settled, failure
				}
			}

			loader.restore(waiting.choices)
		}

		settled = append(settled, result)
	}

	return settled, values.Failure{}
}

func (loader *Loader) cutOver(old string, candidate Instance, kernel Kernel) (string, values.Failure) {
	previous, known := loader.Instances[old]

	if !known {
		return "", values.Rejected(values.Missing)
	}

	if failure := kernel.Retarget(previous.Process, candidate.Process); failure.Failed {
		return "", failure
	}

	delete(loader.Instances, old)

	id := loader.fresh()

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

	return id, values.Failure{}
}
