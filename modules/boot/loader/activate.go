package loader

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type activating map[string]bool

func (loader *Loader) Require(role values.Contract) (string, error) {
	return loader.requireDuring(activating{}, role)
}

func (loader *Loader) requireDuring(path activating, role values.Contract) (string, error) {
	if id, found := loader.published.providerOf(role); found {
		return id, nil
	}

	module, err := loader.staging.moduleFor(role)

	if err != nil {
		return "", err
	}

	return loader.activateDuring(path, module)
}

func (loader *Loader) activate(module string) (string, error) {
	return loader.activateDuring(activating{}, module)
}

func (loader *Loader) activateDuring(path activating, module string) (string, error) {
	if id, found := loader.published.instanceOf(module); found {
		return id, nil
	}

	if path[module] {
		return "", values.Conflict
	}

	path[module] = true

	defer delete(path, module)

	started, err := loader.start(path, module)

	if err != nil {
		return "", err
	}

	return loader.published.publish(started), nil
}

func (loader *Loader) Ready(id string) bool {
	started, err := loader.published.find(id)

	return err == nil && loader.acceptsCalls(started)
}

func (loader *Loader) acceptsCalls(started *instance) bool {
	state, err := loader.kernel.Inspect(started.thread)

	return err == nil && state == values.Waiting
}

func (loader *Loader) Lost(id string) bool {
	started, err := loader.published.find(id)

	return err != nil || slices.ContainsFunc(started.dependencies, func(found dependency) bool {
		return found.required && loader.Lost(found.provider)
	})
}
