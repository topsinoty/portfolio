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
		return values.Encoded(values.Rejected(values.Invalid))
	}

	answer := epoch.controlled

	if request.Service == processService {
		answer = epoch.processed
	}

	value, failure := answer(caller, thread, request.Operation, given, platform)

	if failure.Failed {
		return values.Encoded(failure)
	}

	return values.Encode(output{"ok": value})
}

func (epoch *Epoch) processed(
	caller Caller,
	thread, operation string,
	given arguments,
	platform Platform,
) (output, values.Failure) {
	switch operation {
	case "Inspect":
		state, failure := epoch.Inspect(given.Target)
		return output{"state": state.String()}, failure

	case "Suspend":
		return output{}, epoch.Suspend(caller, given.Target)

	case "Resume":
		return output{}, epoch.Resume(caller, given.Target)

	case "Kill":
		return output{}, epoch.Kill(caller, given.Process, platform)

	case "Yield":
		return output{}, values.Failure{}

	case "Origin":
		found, failure := epoch.Origin(thread)
		return output{"process": found.Process, "tick": found.Tick, "roles": found.Roles}, failure

	case "Wait":
		ended, failure := epoch.Wait(caller, given.Process)
		return output{"end": ended.End.String(), "code": ended.Code}, failure

	case "ForkThread":
		forked, failure := epoch.ForkThread(caller, given.Process, given.Entry, []byte("{}"), platform)
		return output{"thread": forked}, failure
	}

	return output{}, values.Rejected(values.Denied)
}

func (epoch *Epoch) controlled(
	caller Caller,
	_, operation string,
	given arguments,
	platform Platform,
) (output, values.Failure) {
	switch operation {
	case "Grant":
		grant, failure := epoch.Grant(caller, given.Right)
		return output{"grant": grant}, failure

	case "Revoke":
		return output{}, epoch.Revoke(caller, given.Grant, platform)

	case "Reserve":
		lease, failure := epoch.Reserve(caller, given.Process, given.Resource, given.Amount)
		return output{"lease": lease}, failure

	case "Release":
		return output{}, epoch.ReleaseLease(caller, given.Lease)
	}

	return output{}, values.Rejected(values.Denied)
}
