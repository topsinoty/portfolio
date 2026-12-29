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
	Receive() (values.Asked, bool, error)
	Answer(call string, outcome []byte) error
	Forward(call, process string) error
	Resume(target string) error
	Suspend(target string) error
	Inspect(target string) (values.State, error)
	Wait(process string) (values.Ended, error)
	Kill(process string) error
}

func hasEnded(kernel Kernel, process string) (values.Ended, bool) {
	found, err := kernel.Wait(process)

	return found, !errors.Is(err, values.Busy)
}

func stopRunning(kernel Kernel, process string) error {
	if _, over := hasEnded(kernel, process); over {
		return nil
	}

	return kernel.Kill(process)
}
