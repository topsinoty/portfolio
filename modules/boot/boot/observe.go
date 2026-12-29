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

func (live *epoch) call(
	role values.Contract,
	operation string,
	input []byte,
) (json.RawMessage, error) {
	var output json.RawMessage

	now, err := live.system.Now()

	if err != nil {
		return output, err
	}

	deadline, err := values.Deadline(now, live.clock.TransitionTicks)

	if err != nil {
		return output, err
	}

	instance, err := live.loader.Require(role)

	if err != nil {
		return output, err
	}

	process, err := live.loader.Locate(instance)

	if err != nil {
		return output, err
	}

	request := values.Request{
		Service:   role.Service,
		Operation: operation,
		Payload:   input,
	}

	call, err := live.system.Invoke(process, request)

	for err == nil {
		result, taken, refused := live.system.Take(call)

		if taken {
			return values.Decode(result)
		}

		now, err = live.system.Now()

		switch {
		case refused != nil:
			err = refused
		case err == nil && now >= deadline:
			err = live.system.Abandon(call)
		case err == nil:
			_, err = live.run(live.clock.InterruptTicks)
		}
	}

	return output, err
}

type entry struct {
	Category string `json:"category"`
	Detail   string `json:"detail"`
}

func (live *epoch) observe(category, detail string) {
	recorded := values.Encode(entry{Category: category, Detail: detail})

	_, _ = live.call(live.journal, "Record", recorded)
}
