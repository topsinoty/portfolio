package loader

import (
	"strconv"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Facility struct {
	Service string `json:"service" validate:"required"`
	Role    string `json:"role" validate:"required"`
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
	Invocations map[string]string
	Launches    []Launched
	kernel      Kernel
	epoch       string
	next        uint64
}

func New(epoch string, staging *Staging, policy Policy, kernel Kernel) *Loader {
	return &Loader{
		Staging:     staging,
		Policy:      policy,
		Instances:   map[string]*Instance{},
		Invocations: map[string]string{},
		kernel:      kernel,
		epoch:       epoch,
	}
}

func (loader *Loader) Unload(module string) error {
	if _, staged := loader.Staged[module]; !staged {
		return values.Missing
	}

	for _, instance := range loader.Instances {
		if instance.Module == module {
			return values.Busy
		}
	}

	delete(loader.Staged, module)

	return nil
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
