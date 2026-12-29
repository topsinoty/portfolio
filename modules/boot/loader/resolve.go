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

func only[T any](matching []T) (T, error) {
	var none T

	switch len(matching) {
	case 0:
		return none, values.Missing
	case 1:
		return matching[0], nil
	}

	return none, values.Conflict
}

func (loader *Loader) bound(module, role string) bool {
	for _, release := range loader.Catalog {
		if release.Contract.Service != role {
			continue
		}

		if chosen, err := loader.candidate(release.Contract); err == nil && chosen == module {
			return true
		}
	}

	return false
}

func (loader *Loader) facility(service, module string) (string, error) {
	named := false

	for _, facility := range loader.Facilities {
		if facility.Service != service {
			continue
		}

		named = true

		if loader.bound(module, facility.Role) {
			return values.PlatformProvider, nil
		}
	}

	if named {
		return "", values.Denied
	}

	return "", nil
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

func (loader *Loader) candidate(role values.Contract) (string, error) {
	if chosen, found := loader.Choices[role]; found {
		return chosen, nil
	}

	var matching []string

	for _, id := range slices.Sorted(maps.Keys(loader.Staged)) {
		if slices.Contains(loader.Staged[id].Manifest.Exports, role) {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (loader *Loader) Choose(role values.Contract, module string) error {
	stage, staged := loader.Staged[module]

	if !staged || !slices.Contains(stage.Manifest.Exports, role) {
		return values.Invalid
	}

	loader.Choices[role] = module

	return nil
}

func (loader *Loader) Require(role values.Contract, kernel Kernel) (string, error) {
	if live := loader.published(role); live != "" {
		return live, nil
	}

	module, err := loader.candidate(role)

	if err != nil {
		return "", err
	}

	return loader.Activate(module, kernel)
}

func (loader *Loader) Activate(module string, kernel Kernel) (string, error) {
	return loader.activateWithin(module, map[string]bool{}, kernel)
}

func (loader *Loader) activateWithin(
	module string,
	path map[string]bool,
	kernel Kernel,
) (string, error) {
	for _, id := range slices.Sorted(maps.Keys(loader.Instances)) {
		if loader.Instances[id].Module == module {
			return id, nil
		}
	}

	if path[module] {
		return "", values.Conflict
	}

	path[module] = true

	defer delete(path, module)

	instance, err := loader.build(module, path, kernel)

	if err != nil {
		return "", err
	}

	id := loader.fresh()
	loader.Instances[id] = &instance

	return id, nil
}
