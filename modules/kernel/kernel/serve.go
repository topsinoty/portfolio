package kernel

import (
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
)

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

func (epoch *Epoch) serve(caller Caller, thread string, request values.Request, platform Platform) []byte {
	var given arguments

	if json.Unmarshal(request.Payload, &given) != nil {
		return values.Encoded(values.Invalid)
	}

	var value output
	var err error

	if request.Service == processService {
		value, err = epoch.serveProcess(caller, thread, request.Operation, given, platform)
	} else {
		value, err = epoch.serveKernel(caller, request.Operation, given, platform)
	}

	if err != nil {
		return values.Encoded(err)
	}

	return values.Encode(output{"ok": value})
}

func (epoch *Epoch) serveProcess(
	caller Caller,
	thread, operation string,
	given arguments,
	platform Platform,
) (output, error) {
	switch operation {
	case "Inspect":
		state, err := epoch.Inspect(given.Target)
		return output{"state": state.String()}, err

	case "Suspend":
		return output{}, epoch.Suspend(caller, given.Target)

	case "Resume":
		return output{}, epoch.Resume(caller, given.Target)

	case "Kill":
		return output{}, epoch.Kill(caller, given.Process, platform)

	case "Yield":
		return output{}, nil

	case "Origin":
		found, err := epoch.Origin(thread)
		return output{"process": found.Process, "tick": found.Tick, "roles": found.Roles}, err

	case "Wait":
		ended, err := epoch.Wait(caller, given.Process)
		return output{"end": ended.End.String(), "code": ended.Code}, err

	case "ForkThread":
		forked, err := epoch.ForkThread(caller, given.Process, given.Entry, []byte("{}"), platform)
		return output{"thread": forked}, err
	}

	return output{}, values.Denied
}

func (epoch *Epoch) serveKernel(
	caller Caller,
	operation string,
	given arguments,
	platform Platform,
) (output, error) {
	switch operation {
	case "Grant":
		grant, err := epoch.Grant(caller, given.Right)
		return output{"grant": grant}, err

	case "Revoke":
		return output{}, epoch.Revoke(caller, given.Grant, platform)

	case "Reserve":
		lease, err := epoch.Reserve(caller, given.Process, given.Resource, given.Amount)
		return output{"lease": lease}, err

	case "Release":
		return output{}, epoch.ReleaseLease(caller, given.Lease)
	}

	return output{}, values.Denied
}
