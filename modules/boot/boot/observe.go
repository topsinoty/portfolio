package boot

import (
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
)

const (
	journalRole    = "os.journal#Journal"
	displayManager = "os.displaymanager#DisplayManager"
	supervisorRole = "os.supervisor#Supervisor"
)

var empty = []byte("{}")

func role(requested Plan, service string) values.Contract {
	for _, found := range requested.Roles {
		if found.Service == service {
			return found
		}
	}

	return values.Contract{}
}

func (boot *Controller) call(
	role values.Contract,
	operation string,
	input []byte,
	system System,
) (json.RawMessage, error) {
	var output json.RawMessage

	now, err := system.Now()

	if err != nil {
		return output, err
	}

	deadline, err := values.Deadline(now, boot.profile.Clock.TransitionTicks)

	if err != nil {
		return output, err
	}

	instance, err := boot.loader.Require(role, system)

	if err != nil {
		return output, err
	}

	process, err := boot.loader.Locate(instance)

	if err != nil {
		return output, err
	}

	request := values.Request{
		Service:   role.Service,
		Operation: operation,
		Payload:   input,
	}

	call, err := system.Invoke(process, request)

	for err == nil {
		result, taken, refused := system.Take(call)

		if taken {
			return values.Decode(result)
		}

		now, err = system.Now()

		switch {
		case refused != nil:
			err = refused
		case err == nil && now >= deadline:
			err = system.Abandon(call)
		case err == nil:
			_, err = boot.run(boot.profile.Clock.InterruptTicks, system)
		}
	}

	return output, err
}

type entry struct {
	Category string `json:"category"`
	Detail   string `json:"detail"`
}

func (boot *Controller) observe(category, detail string, system System) {
	recorded := values.Encode(entry{Category: category, Detail: detail})

	_, _ = boot.call(boot.journal, "Record", recorded, system)
}

func (boot *Controller) openDesktop(system System) error {
	if boot.desktop.Service == "" {
		return nil
	}

	_, err := boot.call(boot.desktop, "OpenDesktop", empty, system)

	return err
}

func (boot *Controller) Deliver(operation string, input []byte, system System) ([]byte, error) {
	if boot.epoch == "" {
		return []byte{}, values.Closed
	}

	var fields map[string]json.RawMessage

	reserved := operation == "OpenDesktop" || operation == "Finish"

	if json.Unmarshal(input, &fields) != nil || fields == nil || reserved {
		return []byte{}, values.Invalid
	}

	return boot.call(boot.desktop, operation, input, system)
}
