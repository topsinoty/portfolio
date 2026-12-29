package adapters

import (
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/core"
)

const processService = "os.process#Process"

type output = map[string]any

type arguments struct {
	Target   string       `json:"target"`
	Process  string       `json:"process"`
	Entry    string       `json:"entry"`
	Grant    string       `json:"grant"`
	Resource string       `json:"resource"`
	Lease    string       `json:"lease"`
	Amount   uint64       `json:"amount"`
	Right    values.Right `json:"right"`
}

type Requests struct{}

func (Requests) Serve(requester core.Requester, request values.Request) []byte {
	var given arguments

	if json.Unmarshal(request.Payload, &given) != nil {
		return values.Encoded(values.Invalid)
	}

	var value output
	var err error = values.Denied

	switch request.Service {
	case processService:
		value, err = askProcess(requester, request.Operation, given)
	case core.KernelService:
		value, err = askKernel(requester, request.Operation, given)
	}

	if err != nil {
		return values.Encoded(err)
	}

	return values.Encode(output{"ok": value})
}

func askProcess(requester core.Requester, operation string, given arguments) (output, error) {
	switch operation {
	case "Inspect":
		state, err := requester.Inspect(given.Target)
		return output{"state": state.String()}, err

	case "Suspend":
		return output{}, requester.Suspend(given.Target)

	case "Resume":
		return output{}, requester.Resume(given.Target)

	case "Kill":
		return output{}, requester.Kill(given.Process)

	case "Yield":
		return output{}, nil

	case "Origin":
		found, err := requester.Origin()
		roles := append([]string{}, found.Roles...)
		return output{"process": found.Process, "tick": found.Tick, "roles": roles}, err

	case "Wait":
		ended, err := requester.Wait(given.Process)
		return output{"end": ended.End.String(), "code": ended.Code}, err

	case "ForkThread":
		forked, err := requester.ForkThread(given.Process, given.Entry)
		return output{"thread": forked}, err
	}

	return output{}, values.Denied
}

func askKernel(requester core.Requester, operation string, given arguments) (output, error) {
	switch operation {
	case "Grant":
		grant, err := requester.Grant(given.Right)
		return output{"grant": grant}, err

	case "Revoke":
		return output{}, requester.Revoke(given.Grant)

	case "Reserve":
		lease, err := requester.Reserve(given.Process, given.Resource, given.Amount)
		return output{"lease": lease}, err

	case "Release":
		return output{}, requester.Release(given.Lease)
	}

	return output{}, values.Denied
}
