package loader

import "topsinoty.com/modules/contracts/values"

const Application = "os.application#Application"

type typed struct {
	Text    string `json:"text"`
	Entered bool   `json:"entered"`
}

func (loader *Loader) Open(caller, name string) (string, error) {
	application, err := loader.start(name, Application)

	if err != nil {
		return "", err
	}

	loader.adopt(&child{Instance: application, owner: caller, role: Application})

	return application.Process, nil
}

func (loader *Loader) Show(caller, process string) error {
	return loader.sendToApplication(caller, process, "Show", []byte("{}"))
}

func (loader *Loader) Input(caller, process, text string, entered bool) error {
	return loader.sendToApplication(caller, process, "Input", values.Encode(typed{Text: text, Entered: entered}))
}

func (loader *Loader) sendToApplication(caller, process, operation string, payload []byte) error {
	application, err := loader.owned(caller, process)

	if err != nil {
		return err
	}

	if application.role != Application {
		return values.Missing
	}

	return loader.send(application, operation, payload)
}
