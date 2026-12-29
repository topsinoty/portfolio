package loader

import (
	"errors"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (loader *Loader) Sweep(kernel Kernel) error {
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

		if err := kernel.Suspend(instance.Process); err != nil {
			return err
		}
	}

	return nil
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

func (loader *Loader) Deactivate(instance string, kernel Kernel) error {
	found, known := loader.Instances[instance]

	if !known {
		return values.Missing
	}

	if loader.required(instance) {
		return values.Busy
	}

	if err := kernel.Retarget(found.Process, values.AbsentProvider); err != nil {
		return err
	}

	delete(loader.Instances, instance)

	return nil
}

func (loader *Loader) Drain(kernel Kernel) error {
	var refused error

	for len(loader.Instances) > 0 {
		free := slices.DeleteFunc(slices.Sorted(maps.Keys(loader.Instances)), loader.consumed)

		if len(free) == 0 {
			return values.Busy
		}

		for _, instance := range free {
			refused = errors.Join(refused, stop(loader.Instances[instance].Process, kernel))

			delete(loader.Instances, instance)
		}
	}

	return refused
}
