package kernel

import (
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
)

type output = map[string]any

type arguments struct {
	Target   string  `json:"target"`
	Process  string  `json:"process"`
	Entry    string  `json:"entry"`
	Grant    string  `json:"grant"`
	Resource string  `json:"resource"`
	Lease    string  `json:"lease"`
	Amount   *uint64 `json:"amount"`

	Right struct {
		Subject string `json:"subject"`
		Target  string `json:"target"`
		Action  string `json:"action"`
	} `json:"right"`
}

func (epoch *Epoch) serve(caller Caller, thread string, request values.Request, platform Platform) []byte {
	var given arguments

	_ = json.Unmarshal(request.Payload, &given)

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

func present(texts ...string) values.Failure {
	for _, text := range texts {
		if text == "" {
			return values.Rejected(values.Invalid)
		}
	}

	return values.Failure{}
}

func (epoch *Epoch) processed(
	caller Caller,
	thread, operation string,
	given arguments,
	platform Platform,
) (output, values.Failure) {
	required := map[string][]string{
		"Inspect":    {given.Target},
		"Suspend":    {given.Target},
		"Resume":     {given.Target},
		"Kill":       {given.Process},
		"Wait":       {given.Process},
		"ForkThread": {given.Process, given.Entry},
	}

	if failure := present(required[operation]...); failure.Failed {
		return output{}, failure
	}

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

		if failure.Failed {
			return output{}, failure
		}

		if ended == nil {
			return output{}, values.Rejected(values.Busy)
		}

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
	required := map[string][]string{
		"Grant":   {given.Right.Subject, given.Right.Target, given.Right.Action},
		"Revoke":  {given.Grant},
		"Reserve": {given.Process, given.Resource},
		"Release": {given.Lease},
	}

	if failure := present(required[operation]...); failure.Failed {
		return output{}, failure
	}

	switch operation {
	case "Grant":
		grant, failure := epoch.Grant(caller, values.Right{
			Subject: given.Right.Subject,
			Target:  given.Right.Target,
			Action:  given.Right.Action,
		})

		return output{"grant": grant}, failure
	case "Revoke":
		return output{}, epoch.Revoke(caller, given.Grant, platform)
	case "Reserve":
		if given.Amount == nil {
			return output{}, values.Rejected(values.Invalid)
		}

		lease, failure := epoch.Reserve(caller, given.Process, given.Resource, *given.Amount)

		return output{"lease": lease}, failure
	case "Release":
		return output{}, epoch.ReleaseLease(caller, given.Lease)
	}

	return output{}, values.Rejected(values.Denied)
}
