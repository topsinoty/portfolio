package loader

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type Kernel interface {
	Stage(staged values.Staged) error
	Spawn(module string) (process, thread string, err error)
	Grant(right values.Right) (string, error)
	Link(consumer, provider, alias string, contract values.Contract) error
	Retarget(from, to string) error
	Invoke(provider string, request values.Request) (string, error)
	Take(call string) ([]byte, bool, error)
	Forward(call, process string) error
	Resume(target string) error
	Suspend(target string) error
	Inspect(target string) (values.State, error)
	Wait(process string) (values.Ended, error)
	Kill(process string) error
}

func local(service string) string {
	switch service {
	case "os.kernel#Kernel", "os.process#Process":
		return values.KernelProvider
	case "os.loader#Loader":
		return values.LoaderProvider
	case Program:
		return values.Programs
	}

	return ""
}

func (loader *Loader) serving(thread string) bool {
	state, err := loader.kernel.Inspect(thread)

	return err == nil && state == values.Waiting
}

func (loader *Loader) stop(process string) error {
	if _, over := loader.ended(process); over {
		return nil
	}

	return loader.kernel.Kill(process)
}

func (loader *Loader) ended(process string) (values.Ended, bool) {
	found, err := loader.kernel.Wait(process)

	return found, !errors.Is(err, values.Busy)
}
