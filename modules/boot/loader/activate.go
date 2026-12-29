package loader

import "github.com/topsinoty/topsi-lib/go/values"

type activating struct {
	path    map[string]bool
	started []string
}

func newActivating() *activating {
	return &activating{path: map[string]bool{}}
}

func (loader *Loader) Require(role values.Contract) (instance string, err error) {
	return loader.require(newActivating(), role)
}

func (loader *Loader) require(attempt *activating, role values.Contract) (instance string, err error) {
	if instance, found := loader.services.providerOf(role); found {
		return instance, nil
	}

	module, err := loader.staging.moduleFor(role)

	if err != nil {
		return "", err
	}

	return loader.activate(attempt, module)
}

func (loader *Loader) activate(attempt *activating, module string) (instance string, err error) {
	if instance, found := loader.services.instanceOf(module); found {
		return instance, nil
	}

	if attempt.path[module] {
		return "", values.Conflict
	}

	attempt.path[module] = true

	defer delete(attempt.path, module)

	started, err := loader.start(attempt, module, "")

	if err != nil {
		return "", err
	}

	instance = loader.services.publish(started)
	attempt.started = append(attempt.started, instance)

	return instance, nil
}

func (loader *Loader) Ready(instance string) bool {
	provider, err := loader.services.find(instance)

	return err == nil && provider.acceptsCalls()
}

func (loader *Loader) Lost(instance string) bool {
	return loader.services.isLost(instance)
}
