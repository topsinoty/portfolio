package loader

import (
	"iter"
	"maps"
	"slices"
	"strconv"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Facility struct {
	Service string `validate:"required"`
	Role    string `validate:"required"`
}

type Policy struct {
	Ceiling    values.Limits
	Approved   libauthpol.Policy
	Facilities []Facility
}

type Loader struct {
	*Staging
	Policy
	Instances   map[string]*Instance
	Replacing   []Replacement
	Unpublished map[string]*Instance
	children    []*child
	stopped     []string
	kernel      Kernel
	epoch       string
	next        uint64
}

func New(epoch string, staging *Staging, policy Policy, kernel Kernel) *Loader {
	return &Loader{
		Staging:     staging,
		Policy:      policy,
		Instances:   map[string]*Instance{},
		Unpublished: map[string]*Instance{},
		kernel:      kernel,
		epoch:       epoch,
	}
}

func (loader *Loader) Unload(module string) error {
	if _, staged := loader.Staged[module]; !staged {
		return values.Missing
	}

	for user := range loader.running() {
		if user.Module == module {
			return values.Busy
		}
	}

	delete(loader.Staged, module)

	return nil
}

func (loader *Loader) running() iter.Seq[*Instance] {
	return func(yield func(*Instance) bool) {
		started := slices.Collect(maps.Values(loader.Instances))
		started = slices.AppendSeq(started, maps.Values(loader.Unpublished))

		for _, waiting := range loader.Replacing {
			started = append(started, waiting.Candidate)
		}

		for _, found := range started {
			if _, over := loader.ended(found.Process); !over && !yield(found) {
				return
			}
		}
	}
}

func (loader *Loader) Locate(instance string) (string, error) {
	found, known := loader.Instances[instance]

	if !known {
		return "", values.Missing
	}

	return found.Process, nil
}

func (loader *Loader) fresh() string {
	loader.next++

	return loader.epoch + ":instance:" + strconv.FormatUint(loader.next, 10)
}
