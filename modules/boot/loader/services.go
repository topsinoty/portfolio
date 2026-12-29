package loader

import (
	"errors"
	"iter"
	"slices"
	"strconv"

	"github.com/topsinoty/topsi-lib/go/values"
)

type services struct {
	kernel       Kernel
	epoch        string
	issued       uint64
	published    map[string]*process
	retiring     []*process
	replacements []replacement
}

func (services *services) publish(ready *process) (instance string) {
	services.issued++
	instance = services.epoch + ":instance:" + strconv.FormatUint(services.issued, 10)
	services.published[instance] = ready

	return instance
}

func (services *services) find(instance string) (*process, error) {
	found, known := services.published[instance]

	if !known {
		return nil, values.Missing
	}

	return found, nil
}

func (services *services) providerOf(role values.Contract) (instance string, found bool) {
	return services.firstPublished(func(provider *process) bool {
		return slices.Contains(provider.exports, role)
	})
}

func (services *services) instanceOf(module string) (instance string, found bool) {
	return services.firstPublished(func(provider *process) bool { return provider.module == module })
}

func (services *services) firstPublished(matches func(*process) bool) (instance string, found bool) {
	for instance, provider := range ordered(services.published) {
		if matches(provider) {
			return instance, true
		}
	}

	return "", false
}

func (services *services) isLost(instance string) bool {
	provider, err := services.find(instance)

	return err != nil || slices.ContainsFunc(provider.dependencies, func(found dependency) bool {
		return found.required && services.isLost(found.instance)
	})
}

func (services *services) withdraw(instance, successor string) error {
	provider, err := services.find(instance)

	if err != nil {
		return err
	}

	if err := services.kernel.Retarget(provider.id, successor); err != nil {
		return err
	}

	services.retire(instance)

	return nil
}

func (services *services) retire(instance string) {
	services.retiring = append(services.retiring, services.published[instance])
	delete(services.published, instance)
}

func (services *services) abandon(instances []string) error {
	var refused error

	for _, instance := range slices.Backward(instances) {
		refused = errors.Join(refused, services.published[instance].stop())

		delete(services.published, instance)
	}

	return refused
}

func (services *services) retireEnded() (lost []string) {
	for instance, provider := range ordered(services.published) {
		if provider.ended() {
			lost = append(lost, instance)
		}
	}

	for _, instance := range lost {
		services.retire(instance)
	}

	return lost
}

func (services *services) withdrawUnused(kept values.Contract) (withdrawn bool, refused error) {
	for instance, provider := range services.unused() {
		if slices.Contains(provider.exports, kept) {
			continue
		}

		err := services.withdraw(instance, AbsentProvider)
		withdrawn = withdrawn || err == nil
		refused = errors.Join(refused, err)
	}

	return withdrawn, refused
}

func (services *services) unused() iter.Seq2[string, *process] {
	unused := map[string]*process{}

	for instance, provider := range services.published {
		_, used := services.firstPublished(func(user *process) bool { return user.uses(instance) })

		if !used {
			unused[instance] = provider
		}
	}

	return ordered(unused)
}

func (services *services) reap(reports *reports) (removed bool) {
	var draining []*process

	for _, found := range services.retiring {
		if found.ended() {
			reports.add(found, found.unfinished)
		} else {
			draining = append(draining, found)
		}
	}

	removed = len(draining) < len(services.retiring)
	services.retiring = draining

	return removed
}

func (services *services) stopRetiring() error {
	var refused error

	for _, found := range services.retiring {
		refused = errors.Join(refused, found.cutShort())
	}

	return refused
}

func (services *services) stopAll() error {
	var refused error

	for _, waiting := range services.replacements {
		refused = errors.Join(refused, waiting.candidate.stop())
	}

	for len(services.published) > 0 {
		before := len(services.published)

		for instance, provider := range services.unused() {
			refused = errors.Join(refused, provider.stop())

			delete(services.published, instance)
		}

		if len(services.published) == before {
			return errors.Join(refused, values.Busy)
		}
	}

	return refused
}

func (services *services) processes() []*process {
	running := slices.Clone(services.retiring)

	for _, provider := range ordered(services.published) {
		running = append(running, provider)
	}

	for _, waiting := range services.replacements {
		running = append(running, waiting.candidate)
	}

	return running
}
