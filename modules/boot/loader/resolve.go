package loader

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Instance struct {
	Module    string
	Process   string
	Thread    string
	Exports   []values.Contract
	Providers []string
	Required  []string
}

func only[T any](matching []T) (T, values.Failure) {
	var none T

	switch len(matching) {
	case 0:
		return none, values.Rejected(values.Missing)
	case 1:
		return matching[0], values.Failure{}
	}

	return none, values.Rejected(values.Conflict)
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

func (loader *Loader) facility(service, module string) (string, values.Failure) {
	named := false

	for _, facility := range loader.Facilities {
		if facility.Service != service {
			continue
		}

		named = true

		if loader.bound(module, facility.Role) {
			return values.PlatformProvider, values.Failure{}
		}
	}

	if named {
		return "", values.Rejected(values.Denied)
	}

	return "", values.Failure{}
}

func (loader *Loader) roles(module string, manifest Manifest) []string {
	var held []string

	for _, exported := range manifest.Exports {
		if loader.bound(module, exported.Service) {
			held = append(held, exported.Service)
		}
	}

	return held
}

func (loader *Loader) published(role values.Contract) string {
	for _, id := range slices.Sorted(maps.Keys(loader.Instances)) {
		if slices.Contains(loader.Instances[id].Exports, role) {
			return id
		}
	}

	return ""
}

func (loader *Loader) candidate(role values.Contract) (string, values.Failure) {
	if chosen, found := loader.Choices[role]; found {
		stage, staged := loader.Staged[chosen]

		if !staged || !slices.Contains(stage.Manifest.Exports, role) {
			return "", values.Rejected(values.Missing)
		}

		return chosen, values.Failure{}
	}

	var matching []string

	for _, id := range slices.Sorted(maps.Keys(loader.Staged)) {
		if slices.Contains(loader.Staged[id].Manifest.Exports, role) {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (loader *Loader) Choose(role values.Contract, module string) values.Failure {
	stage, staged := loader.Staged[module]

	if !staged || !slices.Contains(stage.Manifest.Exports, role) {
		return values.Rejected(values.Invalid)
	}

	loader.Choices[role] = module

	return values.Failure{}
}

func (loader *Loader) Require(role values.Contract, kernel Kernel) (string, values.Failure) {
	if live := loader.published(role); live != "" {
		return live, values.Failure{}
	}

	module, failure := loader.candidate(role)

	if failure.Failed {
		return "", failure
	}

	return loader.Activate(module, kernel)
}

func (loader *Loader) Activate(module string, kernel Kernel) (string, values.Failure) {
	return loader.activateWithin(module, map[string]bool{}, kernel)
}

func (loader *Loader) activateWithin(
	module string,
	path map[string]bool,
	kernel Kernel,
) (string, values.Failure) {
	for _, id := range slices.Sorted(maps.Keys(loader.Instances)) {
		if loader.Instances[id].Module == module {
			return id, values.Failure{}
		}
	}

	if path[module] {
		return "", values.Rejected(values.Conflict)
	}

	path[module] = true

	instance, failure := loader.build(module, path, kernel)

	if failure.Failed {
		return "", failure
	}

	id := loader.fresh()
	loader.Instances[id] = &instance

	return id, values.Failure{}
}
