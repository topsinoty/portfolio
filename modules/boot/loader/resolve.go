package loader

import (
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

func (loader *Loader) Require(role values.Contract) (string, error) {
	if live := loader.published(role); live != "" {
		return live, nil
	}

	module, err := loader.candidate(role)

	if err != nil {
		return "", err
	}

	return loader.Activate(module)
}

func (loader *Loader) Activate(module string) (string, error) {
	return loader.activateWithin(module, map[string]bool{})
}

func (loader *Loader) activateWithin(
	module string,
	path map[string]bool,
) (string, error) {
	for id, instance := range ordered(loader.Instances) {
		if instance.Module == module {
			return id, nil
		}
	}

	if path[module] {
		return "", values.Conflict
	}

	path[module] = true

	defer delete(path, module)

	instance, err := loader.build(module, path)

	if err != nil {
		return "", err
	}

	id := loader.fresh()
	loader.Instances[id] = &instance

	return id, nil
}

func (loader *Loader) published(role values.Contract) string {
	for id, instance := range ordered(loader.Instances) {
		if slices.Contains(instance.Exports, role) {
			return id
		}
	}

	return ""
}

func (staging *Staging) Choose(role values.Contract, module string) error {
	stage, staged := staging.Staged[module]

	if !staged || !slices.Contains(stage.Manifest.Exports, role) {
		return values.Invalid
	}

	staging.Choices[role] = module

	return nil
}

func (staging *Staging) candidate(role values.Contract) (string, error) {
	if chosen, found := staging.Choices[role]; found {
		return chosen, nil
	}

	var matching []string

	for id, stage := range ordered(staging.Staged) {
		if slices.Contains(stage.Manifest.Exports, role) {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (staging *Staging) bound(module, role string) bool {
	for _, release := range staging.Catalog {
		if release.Contract.Service != role {
			continue
		}

		if chosen, err := staging.candidate(release.Contract); err == nil && chosen == module {
			return true
		}
	}

	return false
}

func (staging *Staging) roles(module string, manifest Manifest) []string {
	var held []string

	for _, exported := range manifest.Exports {
		if staging.bound(module, exported.Service) {
			held = append(held, exported.Service)
		}
	}

	return held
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
