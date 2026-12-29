package loader

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (loader *Loader) deactivate(id string) error {
	if _, err := loader.published.find(id); err != nil {
		return err
	}

	for user := range loader.running() {
		if user.requires(id) {
			return values.Busy
		}
	}

	return loader.withdraw(id, values.AbsentProvider)
}

func (loader *Loader) withdraw(id, successor string) error {
	provider, err := loader.published.find(id)

	if err != nil {
		return err
	}

	if err := loader.kernel.Retarget(provider.process, successor); err != nil {
		return err
	}

	loader.unpublish(id)

	return nil
}

func (loader *Loader) unpublish(id string) {
	loader.unpublished.add(&unpublishedProcess{instance: loader.published.instances[id], origin: asProvider})
	loader.published.remove(id)
}

func (loader *Loader) withdrawDead() error {
	var dead []string

	for id, provider := range ordered(loader.published.instances) {
		if _, over := hasEnded(loader.kernel, provider.process); over {
			dead = append(dead, id)
		}
	}

	for _, id := range dead {
		loader.unpublish(id)
	}

	for _, user := range ordered(loader.published.instances) {
		if !slices.ContainsFunc(dead, user.requires) {
			continue
		}

		if err := loader.kernel.Suspend(user.process); err != nil {
			return err
		}
	}

	return nil
}
