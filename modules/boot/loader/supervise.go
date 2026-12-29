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

func (loader *Loader) Deactivate(instance string, kernel Kernel) values.Failure {
	found, known := loader.Instances[instance]

	if !known {
		return values.Rejected(values.Missing)
	}

	for _, other := range loader.Instances {
		if slices.Contains(other.Providers, instance) {
			return values.Rejected(values.Busy)
		}
	}

	delete(loader.Instances, instance)

	return kernel.Kill(found.Process)
}
