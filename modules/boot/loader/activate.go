package loader

import "github.com/topsinoty/topsi-lib/go/values"

type activating map[string]bool

func (loader *Loader) Require(role values.Contract) (instance string, err error) {
	return loader.require(activating{}, role)
}

func (loader *Loader) require(path activating, role values.Contract) (instance string, err error) {
	if instance, found := loader.services.providerOf(role); found {
		return instance, nil
	}

	module, err := loader.staging.moduleFor(role)

	if err != nil {
		return "", err
	}

	return loader.activate(path, module)
}

func (loader *Loader) activate(path activating, module string) (instance string, err error) {
	if instance, found := loader.services.instanceOf(module); found {
		return instance, nil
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

	return loader.services.publish(started), nil
}

func (loader *Loader) Ready(instance string) bool {
	provider, err := loader.services.find(instance)

	return err == nil && provider.acceptsCalls()
}

func (loader *Loader) Lost(instance string) bool {
	return loader.services.isLost(instance)
}
