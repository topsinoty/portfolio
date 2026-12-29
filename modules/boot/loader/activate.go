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

func (loader *Loader) published(role values.Contract) string {
	for id, instance := range ordered(loader.Instances) {
		if slices.Contains(instance.Exports, role) {
			return id
		}
	}

	return ""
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
