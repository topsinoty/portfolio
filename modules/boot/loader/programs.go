package loader

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

const (
	applicationService = "os.application#Application"
	programService     = "os.program#Program"
)

func (loader *Loader) runForCall(call, program string) error {
	started, err := loader.startNamed(program, programService)

	if err != nil {
		return err
	}

	if err := loader.kernel.Forward(call, started.process); err != nil {
		return errors.Join(loader.kernel.Kill(started.process), err)
	}

	loader.unpublished.add(&unpublishedProcess{instance: started, origin: forCall})

	return nil
}

func (loader *Loader) launchProgram(caller, program string, arguments []byte) (process string, err error) {
	started, err := loader.startNamed(program, programService)

	if err != nil {
		return "", err
	}

	launched := &unpublishedProcess{instance: started, origin: byLaunch, owner: caller}
	request := values.Request{Service: programService, Operation: "Run", Payload: arguments}

	if err := loader.unpublished.send(launched, request); err != nil {
		return "", errors.Join(loader.kernel.Kill(started.process), err)
	}

	loader.unpublished.add(launched)

	return started.process, nil
}

func (loader *Loader) openWindow(caller, application string) (process string, err error) {
	started, err := loader.startNamed(application, applicationService)

	if err != nil {
		return "", err
	}

	loader.unpublished.add(&unpublishedProcess{instance: started, origin: asWindow, owner: caller})

	return started.process, nil
}

func (loader *Loader) showWindow(caller, process string) error {
	return loader.sendToWindow(caller, process, "Show", []byte("{}"))
}

func (loader *Loader) inputToWindow(caller, process, text string, entered bool) error {
	typed := struct {
		Text    string `json:"text"`
		Entered bool   `json:"entered"`
	}{text, entered}

	return loader.sendToWindow(caller, process, "Input", values.Encode(typed))
}

func (loader *Loader) cancel(caller, process string) error {
	owned, err := loader.unpublished.ownedBy(caller, process)

	if err != nil {
		return err
	}

	return loader.unpublished.stop(owned)
}

func (loader *Loader) startNamed(name, service string) (*instance, error) {
	module, err := loader.staging.moduleNamed(name, service)

	if err != nil {
		return nil, err
	}

	return loader.start(activating{}, module)
}

func (loader *Loader) sendToWindow(caller, process, operation string, payload []byte) error {
	window, err := loader.unpublished.ownedBy(caller, process)

	if err != nil {
		return err
	}

	if window.origin != asWindow {
		return values.Missing
	}

	return loader.unpublished.send(window, values.Request{
		Service:   applicationService,
		Operation: operation,
		Payload:   payload,
	})
}
