package loader

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (loader *Loader) Sweep(kernel Kernel) values.Failure {
	var gone []string

	for _, id := range slices.Sorted(maps.Keys(loader.Instances)) {
		if _, over := ended(loader.Instances[id].Process, kernel); over {
			gone = append(gone, id)
		}
	}

	for _, id := range gone {
		delete(loader.Instances, id)
	}

	for _, id := range slices.Sorted(maps.Keys(loader.Instances)) {
		instance := loader.Instances[id]
		stranded := slices.ContainsFunc(instance.Required, func(provider string) bool {
			return slices.Contains(gone, provider)
		})

		if !stranded {
			continue
		}

		if failure := kernel.Suspend(instance.Process); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}

func (loader *Loader) Ready(instance string, kernel Kernel) bool {
	found, known := loader.Instances[instance]

	return known && serving(found.Thread, kernel)
}

func (loader *Loader) consumed(instance string) bool {
	for _, other := range loader.Instances {
		if slices.Contains(other.Providers, instance) {
			return true
		}
	}

	return false
}

func (loader *Loader) required(instance string) bool {
	for _, other := range loader.Instances {
		if slices.Contains(other.Required, instance) {
			return true
		}
	}

	return false
}

func (loader *Loader) Deactivate(instance string, kernel Kernel) values.Failure {
	found, known := loader.Instances[instance]

	if !known {
		return values.Rejected(values.Missing)
	}

	if loader.required(instance) {
		return values.Rejected(values.Busy)
	}

	if failure := kernel.Retarget(found.Process, values.AbsentProvider); failure.Failed {
		return failure
	}

	delete(loader.Instances, instance)

	return values.Failure{}
}

func (loader *Loader) Drain(kernel Kernel) values.Failure {
	var refused values.Failure

	for len(loader.Instances) > 0 {
		free := slices.DeleteFunc(slices.Sorted(maps.Keys(loader.Instances)), loader.consumed)

		if len(free) == 0 {
			return values.Rejected(values.Busy)
		}

		for _, instance := range free {
			if failure := stop(loader.Instances[instance].Process, kernel); failure.Failed {
				refused = failure
			}

			delete(loader.Instances, instance)
		}
	}

	return refused
}
