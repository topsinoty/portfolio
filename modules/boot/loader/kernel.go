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

func serving(thread string, kernel Kernel) bool {
	state, err := kernel.Inspect(thread)

	return err == nil && state == values.Waiting
}

func stop(process string, kernel Kernel) error {
	if _, over := ended(process, kernel); over {
		return nil
	}

	return kernel.Kill(process)
}

func ended(process string, kernel Kernel) (values.Ended, bool) {
	found, err := kernel.Wait(process)

	return found, !errors.Is(err, values.Busy)
}
