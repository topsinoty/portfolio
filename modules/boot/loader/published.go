package loader

import (
	"slices"
	"strconv"

	"topsinoty.com/modules/contracts/values"
)

type instance struct {
	module       string
	process      string
	thread       string
	exports      []values.Contract
	dependencies []dependency
}

type dependency struct {
	provider string
	required bool
}

func (user *instance) uses(id string) bool {
	return slices.ContainsFunc(user.dependencies, func(found dependency) bool { return found.provider == id })
}

func (user *instance) requires(id string) bool {
	return slices.Contains(user.dependencies, dependency{provider: id, required: true})
}

func (user *instance) follow(old, successor string) {
	for index := range user.dependencies {
		if user.dependencies[index].provider == old {
			user.dependencies[index].provider = successor
		}
	}
}

type published struct {
	epoch     string
	issued    uint64
	instances map[string]*instance
}

func (published *published) publish(ready *instance) string {
	published.issued++
	id := published.epoch + ":instance:" + strconv.FormatUint(published.issued, 10)
	published.instances[id] = ready

	return id
}

func (published *published) remove(id string) {
	delete(published.instances, id)
}

func (published *published) find(id string) (*instance, error) {
	found, known := published.instances[id]

	if !known {
		return nil, values.Missing
	}

	return found, nil
}

func (published *published) providerOf(role values.Contract) (id string, found bool) {
	for id, provider := range ordered(published.instances) {
		if slices.Contains(provider.exports, role) {
			return id, true
		}
	}

	return "", false
}

func (published *published) instanceOf(module string) (id string, found bool) {
	for id, provider := range ordered(published.instances) {
		if provider.module == module {
			return id, true
		}
	}

	return "", false
}

func (published *published) unused() []string {
	var unused []string

	for id := range ordered(published.instances) {
		used := false

		for _, user := range published.instances {
			used = used || user.uses(id)
		}

		if !used {
			unused = append(unused, id)
		}
	}

	return unused
}
