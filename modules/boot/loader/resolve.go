package loader

import (
	"maps"
	"slices"

	"topsinoty.com/modules/boot/kernel"
)

type Instance struct {
	Module    string
	Process   string
	Exports   []kernel.Contract
	Providers []string
	Required  []string
}

func ordered[V any](found map[string]V) []string {
	return slices.Sorted(maps.Keys(found))
}

func (loader *Loader) bound(module, role string) bool {
	for _, release := range loader.Catalog {
		if release.Contract.Service != role {
			continue
		}
		if chosen, failure := loader.candidate(release.Contract); !failure.Failed && chosen == module {
			return true
		}
	}
	return false
}

func (loader *Loader) facility(service, module string) (string, kernel.Failure) {
	named := false
	for facility := range loader.Facilities {
		if facility.Service != service {
			continue
		}
		named = true
		if loader.bound(module, facility.Role) {
			return kernel.PlatformProvider, kernel.Failure{}
		}
	}
	if named {
		return "", kernel.Rejected(kernel.Denied)
	}
	return "", kernel.Failure{}
}

func (loader *Loader) approved(module string, need kernel.Need) bool {
	for approval := range loader.Approved {
		if approval.Target == need.Target && approval.Action == need.Action && loader.bound(module, approval.Role) {
			return true
		}
	}
	return false
}

func (loader *Loader) published(role kernel.Contract) string {
	for _, id := range ordered(loader.Instances) {
		if slices.Contains(loader.Instances[id].Exports, role) {
			return id
		}
	}
	return ""
}

func (loader *Loader) candidate(role kernel.Contract) (string, kernel.Failure) {
	if chosen, found := loader.Choices[role]; found {
		if stage, staged := loader.Staged[chosen]; staged && slices.Contains(stage.Manifest.Exports, role) {
			return chosen, kernel.Failure{}
		}
		return "", kernel.Rejected(kernel.Missing)
	}
	var matching []string
	for _, id := range ordered(loader.Staged) {
		if slices.Contains(loader.Staged[id].Manifest.Exports, role) {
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

func (loader *Loader) Require(role kernel.Contract, epoch *kernel.Epoch, platform kernel.Platform) (string, kernel.Failure) {
	if live := loader.published(role); live != "" {
		return live, kernel.Failure{}
	}
	module, failure := loader.candidate(role)
	if failure.Failed {
		return "", failure
	}
	return loader.Activate(module, epoch, platform)
}

func (loader *Loader) Activate(module string, epoch *kernel.Epoch, platform kernel.Platform) (string, kernel.Failure) {
	return loader.activateWithin(module, map[string]bool{}, epoch, platform)
}

func (loader *Loader) activateWithin(module string, path map[string]bool, epoch *kernel.Epoch, platform kernel.Platform) (string, kernel.Failure) {
	for _, id := range ordered(loader.Instances) {
		if loader.Instances[id].Module == module {
			return id, kernel.Failure{}
		}
	}
	if path[module] {
		return "", kernel.Rejected(kernel.Conflict)
	}
	path[module] = true
	instance, failure := loader.build(module, path, epoch, platform)
	if failure.Failed {
		return "", failure
	}
	if slices.ContainsFunc(instance.Exports, func(contract kernel.Contract) bool { return contract.Service == Program }) {
		if failure := epoch.Isolate(kernel.Loader, instance.Process, Program); failure.Failed {
			return "", failure
		}
	}
	id := loader.fresh(epoch.ID)
	loader.Instances[id] = &instance
	return id, kernel.Failure{}
}
