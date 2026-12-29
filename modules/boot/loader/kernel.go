package loader

import "topsinoty.com/modules/contracts/values"

type Kernel interface {
	Stage(staged values.Staged) values.Failure
	Spawn(module string) (process, thread string, failure values.Failure)
	Grant(right values.Right) (string, values.Failure)
	Link(consumer, provider, alias string, contract values.Contract) values.Failure
	Retarget(from, to string) values.Failure
	Invoke(provider string, request values.Request) (string, values.Failure)
	Take(call string) ([]byte, bool, values.Failure)
	Forward(call, process string) values.Failure
	Resume(target string) values.Failure
	Suspend(target string) values.Failure
	Inspect(target string) (values.State, values.Failure)
	Wait(process string) (values.Ended, values.Failure)
	Kill(process string) values.Failure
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
	state, failure := kernel.Inspect(thread)

	return !failure.Failed && state == values.Waiting
}

func stop(process string, kernel Kernel) values.Failure {
	if _, over := ended(process, kernel); over {
		return values.Failure{}
	}

	return kernel.Kill(process)
}

func ended(process string, kernel Kernel) (values.Ended, bool) {
	found, failure := kernel.Wait(process)

	return found, !failure.Failed || failure != values.Rejected(values.Busy)
}
