package loader

import (
	"iter"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Facility struct {
	Service string `validate:"required"`
	Role    string `validate:"required"`
}

type Policy struct {
	Ceiling         values.Limits
	Approved        libauthpol.Policy
	Facilities      []Facility
	TransitionTicks uint64
}

type Loader struct {
	kernel       Kernel
	policy       Policy
	staging      *Staging
	published    *published
	unpublished  *unpublished
	replacements *replacements
	closed       bool
}

func New(epoch string, staging *Staging, policy Policy, kernel Kernel) *Loader {
	return &Loader{
		kernel:       kernel,
		policy:       policy,
		staging:      staging,
		published:    &published{epoch: epoch, instances: map[string]*instance{}},
		unpublished:  &unpublished{kernel: kernel},
		replacements: &replacements{},
	}
}

func (loader *Loader) unload(module string) error {
	if _, err := loader.staging.find(module); err != nil {
		return err
	}

	for user := range loader.running() {
		if user.module == module {
			return values.Busy
		}
	}

	loader.staging.remove(module)

	return nil
}

func (loader *Loader) Locate(id string) (process string, err error) {
	located, err := loader.published.find(id)

	if err != nil {
		return "", err
	}

	return located.process, nil
}

func (loader *Loader) ApplyProcessChanges(now uint64) (moved bool, err error) {
	if err := loader.withdrawDead(); err != nil {
		return false, err
	}

	reaped, err := loader.unpublished.reap()

	if err != nil {
		return false, err
	}

	replaced, err := loader.concludeReplacements(now)

	return reaped || replaced, err
}

func (loader *Loader) TakeReports() []Report {
	return loader.unpublished.takeReports()
}

func (loader *Loader) running() iter.Seq[*instance] {
	var started []*instance

	for _, provider := range ordered(loader.published.instances) {
		started = append(started, provider)
	}

	for _, found := range loader.unpublished.processes {
		started = append(started, found.instance)
	}

	for _, waiting := range loader.replacements.waiting {
		started = append(started, waiting.candidate)
	}

	return func(yield func(*instance) bool) {
		for _, found := range started {
			if _, over := hasEnded(loader.kernel, found.process); !over && !yield(found) {
				return
			}
		}
	}
}
