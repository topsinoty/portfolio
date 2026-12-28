package loader

import (
	"slices"

	"topsinoty.com/modules/bootloader/kernel"
)

func (loader *Loader) Sweep(epoch *kernel.Epoch) kernel.Failure {
	var ended []string
	for _, id := range ordered(loader.Instances) {
		if found, known := epoch.Processes[loader.Instances[id].Process]; !known || found.End != nil {
			ended = append(ended, id)
		}
	}
	for _, id := range ended {
		delete(loader.Instances, id)
	}
	for _, id := range ordered(loader.Instances) {
		instance := loader.Instances[id]
		if !slices.ContainsFunc(instance.Required, func(provider string) bool { return slices.Contains(ended, provider) }) {
			continue
		}
		if failure := epoch.Suspend(kernel.Loader, instance.Process); failure.Failed {
			return failure
		}
	}
	return kernel.Failure{}
}

func (loader *Loader) Ready(instance string, epoch *kernel.Epoch) bool {
	found, known := loader.Instances[instance]
	return known && serving(found.Process, epoch)
}

func serving(process string, epoch *kernel.Epoch) bool {
	found, known := epoch.Processes[process]
	if !known || len(found.Threads) == 0 {
		return false
	}
	thread, live := epoch.Threads[found.Threads[0]]
	return live && thread.State == kernel.Waiting
}

func (loader *Loader) Deactivate(instance string, epoch *kernel.Epoch, platform kernel.Platform) kernel.Failure {
	found, known := loader.Instances[instance]
	if !known {
		return kernel.Rejected(kernel.Missing)
	}
	for _, other := range loader.Instances {
		if slices.Contains(other.Providers, instance) {
			return kernel.Rejected(kernel.Busy)
		}
	}
	delete(loader.Instances, instance)
	return epoch.Kill(kernel.Loader, found.Process, platform)
}
