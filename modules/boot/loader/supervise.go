package loader

import (
	"errors"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (loader *Loader) Ready(instance string) bool {
	found, known := loader.Instances[instance]

	return known && loader.serving(found.Thread)
}

func (loader *Loader) Lost(instance string) bool {
	found, known := loader.Instances[instance]

	return !known || slices.ContainsFunc(found.Required, loader.Lost)
}

func (loader *Loader) Sweep() error {
	var gone []string

	for id, instance := range ordered(loader.Instances) {
		if _, over := loader.ended(instance.Process); over {
			gone = append(gone, id)
		}
	}

	for _, id := range gone {
		loader.unpublish(id)
	}

	for _, instance := range ordered(loader.Instances) {
		stranded := slices.ContainsFunc(instance.Required, func(provider string) bool {
			return slices.Contains(gone, provider)
		})

		if !stranded {
			continue
		}

		if err := loader.kernel.Suspend(instance.Process); err != nil {
			return err
		}
	}

	return nil
}

func (loader *Loader) Deactivate(instance string) error {
	found, known := loader.Instances[instance]

	if !known {
		return values.Missing
	}

	if loader.required(instance) {
		return values.Busy
	}

	if err := loader.kernel.Retarget(found.Process, values.AbsentProvider); err != nil {
		return err
	}

	loader.unpublish(instance)

	return nil
}

func (loader *Loader) unpublish(id string) {
	instance := loader.Instances[id]
	loader.Unpublished[instance.Process] = instance

	delete(loader.Instances, id)
}

func (loader *Loader) required(instance string) bool {
	for user := range loader.running() {
		if slices.Contains(user.Required, instance) {
			return true
		}
	}

	return false
}

func (loader *Loader) EndChildren() error {
	var refused error

	for _, found := range loader.children {
		refused = errors.Join(refused, loader.end(found))
	}

	loader.children = nil

	return refused
}

func (loader *Loader) Drain() error {
	refused := loader.EndChildren()

	for len(loader.Instances) > 0 {
		free := slices.DeleteFunc(slices.Sorted(maps.Keys(loader.Instances)), loader.consumed)

		if len(free) == 0 {
			return values.Busy
		}

		for _, instance := range free {
			refused = errors.Join(refused, loader.stop(loader.Instances[instance].Process))

			delete(loader.Instances, instance)
		}
	}

	return refused
}

func (loader *Loader) consumed(instance string) bool {
	for _, other := range loader.Instances {
		if slices.Contains(other.Providers, instance) {
			return true
		}
	}

	return false
}
