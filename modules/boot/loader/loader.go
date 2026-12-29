package loader

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

type Facility struct {
	Service string `validate:"required"`
	Role    string `validate:"required"`
}

type Rule struct {
	Role   string `validate:"required"`
	Target string `validate:"required"`
	Action string `validate:"required"`
}

type Policy struct {
	Ceiling         Limits
	Approve         []Rule
	Facilities      []Facility
	TransitionTicks uint64
}

type Authority interface {
	Check(rules []Rule, roles []string, target, action string) error
}

type Loader struct {
	kernel    Kernel
	authority Authority
	encoding  Encoding
	policy    Policy
	staging   *Staging
	services  *services
	windows   *windows
	programs  *programs
	reports   *reports
	closed    bool

	superseded []string
}

func New(
	epoch string,
	staging *Staging,
	policy Policy,
	kernel Kernel,
	authority Authority,
	encoding Encoding,
) *Loader {
	return &Loader{
		kernel:    kernel,
		authority: authority,
		encoding:  encoding,
		policy:    policy,
		staging:   staging,
		services:  &services{kernel: kernel, epoch: epoch, published: map[string]*process{}},
		windows:   &windows{kernel: kernel, encoding: encoding},
		programs:  &programs{kernel: kernel},
		reports:   &reports{},
	}
}

func (loader *Loader) Locate(instance string) (process string, err error) {
	located, err := loader.services.find(instance)

	if err != nil {
		return "", err
	}

	return located.id, nil
}

func (loader *Loader) ApplyProcessChanges(now uint64) (moved bool, err error) {
	if err := loader.suspendConsumersOfEnded(); err != nil {
		return false, err
	}

	reaped, err := loader.reap()

	if err != nil {
		return false, err
	}

	replaced, err := loader.concludeReplacements(now)

	return reaped || replaced, err
}

func (loader *Loader) suspendConsumersOfEnded() error {
	lost := loader.services.retireEnded()

	for _, consumer := range loader.running() {
		if !slices.ContainsFunc(lost, consumer.requires) || consumer.ended() {
			continue
		}

		if err := loader.kernel.Suspend(consumer.id); err != nil {
			return err
		}
	}

	return nil
}

func (loader *Loader) reap() (moved bool, refused error) {
	retired := loader.services.reap(loader.reports)
	closed, unclosed := loader.windows.reap(loader.reports)
	called := loader.programs.reapCalled(loader.reports)
	unstopped := loader.programs.reapLaunched(loader.reports)
	delivered := loader.programs.deliverResults(loader.windows.sendResult)

	loader.superseded = slices.DeleteFunc(loader.superseded, func(module string) bool {
		return !errors.Is(loader.unload(module), values.Busy)
	})

	return retired || closed || called || delivered, errors.Join(unclosed, unstopped)
}

func (loader *Loader) TakeReports() []Report {
	return loader.reports.take()
}

func (loader *Loader) unload(module string) error {
	if _, err := loader.staging.find(module); err != nil {
		return err
	}

	if loader.isInUse(func(user *process) bool { return user.module == module }) {
		return values.Busy
	}

	loader.staging.remove(module)

	return nil
}

func (loader *Loader) deactivate(instance string) error {
	if _, err := loader.services.find(instance); err != nil {
		return err
	}

	if loader.isInUse(func(user *process) bool { return user.requires(instance) }) {
		return values.Busy
	}

	return loader.services.withdraw(instance, AbsentProvider)
}

func (loader *Loader) isInUse(by func(*process) bool) bool {
	return slices.ContainsFunc(loader.running(), func(user *process) bool { return by(user) && !user.ended() })
}

func (loader *Loader) running() []*process {
	return slices.Concat(loader.services.processes(), loader.windows.processes(), loader.programs.processes())
}
