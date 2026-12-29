package kernel

import (
	"encoding/json"

	"github.com/go-playground/validator/v10"

	"topsinoty.com/modules/contracts/values"
)

var validate = validator.New()

type output = map[string]any

type arguments struct {
	Target   string       `json:"target" validate:"required"`
	Process  string       `json:"process" validate:"required"`
	Entry    string       `json:"entry" validate:"required"`
	Grant    string       `json:"grant" validate:"required"`
	Resource string       `json:"resource" validate:"required"`
	Lease    string       `json:"lease" validate:"required"`
	Amount   *uint64      `json:"amount" validate:"required"`
	Right    values.Right `json:"right"`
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

func (epoch *Epoch) processed(
	caller Caller,
	thread, operation string,
	given arguments,
	platform Platform,
) (output, values.Failure) {
	required := map[string][]string{
		"Inspect":    {"Target"},
		"Suspend":    {"Target"},
		"Resume":     {"Target"},
		"Kill":       {"Process"},
		"Wait":       {"Process"},
		"ForkThread": {"Process", "Entry"},
	}

	if validate.StructPartial(given, required[operation]...) != nil {
		return output{}, values.Rejected(values.Invalid)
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
		"Grant":   {"Right.Subject", "Right.Target", "Right.Action"},
		"Revoke":  {"Grant"},
		"Reserve": {"Process", "Resource", "Amount"},
		"Release": {"Lease"},
	}

	if validate.StructPartial(given, required[operation]...) != nil {
		return output{}, values.Rejected(values.Invalid)
	}

	switch operation {
	case "Grant":
		grant, failure := epoch.Grant(caller, given.Right)

		return output{"grant": grant}, failure
	case "Revoke":
		return output{}, epoch.Revoke(caller, given.Grant, platform)
	case "Reserve":
		lease, failure := epoch.Reserve(caller, given.Process, given.Resource, *given.Amount)

		return output{"lease": lease}, failure
	case "Release":
		return output{}, epoch.ReleaseLease(caller, given.Lease)
	}

	return output{}, values.Rejected(values.Denied)
}
