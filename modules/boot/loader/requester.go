package loader

import "github.com/topsinoty/topsi-lib/go/values"

type Requester struct {
	loader *Loader
	call   string
	caller string
	now    uint64
}

func (loader *Loader) ServeRequests(now uint64) (served bool, err error) {
	for {
		if err := loader.suspendConsumersOfEnded(); err != nil {
			return served, err
		}

		asked, waiting, err := loader.kernel.Receive()

		if err != nil || !waiting {
			return served, err
		}

		served = true

		if err := loader.serve(asked, now); err != nil {
			return served, err
		}
	}
}

func (loader *Loader) serve(asked Asked, now uint64) error {
	if loader.closed {
		return loader.kernel.Answer(asked.Call, values.Encoded(values.Closed))
	}

	requester := Requester{loader: loader, call: asked.Call, caller: asked.Caller, now: now}
	outcome, answered := loader.encoding.Serve(requester, asked.Request)

	if !answered {
		return nil
	}

	return loader.kernel.Answer(asked.Call, outcome)
}

func (requester Requester) Inspect(artifact []byte) (Stage, error) {
	return requester.loader.staging.verify(artifact)
}

func (requester Requester) Load(artifact []byte) (Stage, error) {
	return requester.loader.staging.add(artifact)
}

func (requester Requester) Approve(module string) error {
	return requester.loader.staging.approve(module)
}

func (requester Requester) Activate(module string) (instance string, err error) {
	return requester.loader.activate(newActivating(), module)
}

func (requester Requester) Require(role values.Contract) (instance string, err error) {
	return requester.loader.Require(role)
}

func (requester Requester) Locate(instance string) (process string, err error) {
	return requester.loader.Locate(instance)
}

func (requester Requester) Deactivate(instance string) error {
	return requester.loader.deactivate(instance)
}

func (requester Requester) Unload(module string) error {
	return requester.loader.unload(module)
}

func (requester Requester) StartReplacing(instance string, artifact []byte) error {
	return requester.loader.replace(instance, artifact, requester.call, requester.now)
}

func (requester Requester) ListReleases() []values.Contract {
	var contracts []values.Contract

	for _, release := range requester.loader.staging.releases() {
		contracts = append(contracts, release.Contract)
	}

	return contracts
}

func (requester Requester) GetRelease(contract values.Contract) (Release, error) {
	return releaseOf(requester.loader.staging.releases(), contract)
}

func (requester Requester) Open(application string) (process string, err error) {
	started, err := requester.loader.startNamed(application, applicationService)

	if err != nil {
		return "", err
	}

	requester.loader.windows.add(started, requester.caller)

	return started.id, nil
}

func (requester Requester) Show(process string) error {
	return requester.loader.windows.show(requester.caller, process)
}

func (requester Requester) Input(process, text string, entered bool) error {
	return requester.loader.windows.input(requester.caller, process, text, entered)
}

func (requester Requester) ForwardToProgram(program string) error {
	started, err := requester.loader.startNamed(program, ProgramService)

	if err != nil {
		return err
	}

	return requester.loader.programs.forward(requester.call, started)
}

func (requester Requester) Launch(program string, arguments []byte) (process string, err error) {
	started, err := requester.loader.startNamed(program, ProgramService)

	if err != nil {
		return "", err
	}

	if err := requester.loader.programs.launch(requester.caller, started, arguments); err != nil {
		return "", err
	}

	return started.id, nil
}

func (requester Requester) Cancel(process string) error {
	if window, err := requester.loader.windows.openedBy(requester.caller, process); err == nil {
		return window.stop()
	}

	program, err := requester.loader.programs.launchedBy(requester.caller, process)

	if err != nil {
		return err
	}

	return program.stop()
}
