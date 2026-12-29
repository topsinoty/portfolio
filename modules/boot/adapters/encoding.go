package adapters

import (
	"encoding/json"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
)

const programService = "os.program#Program"

type Encoding struct{}

type output = map[string]any

type arguments struct {
	Artifact    []byte
	Module      string
	Instance    string
	Process     string
	Program     string
	Application string
	Text        string
	Entered     bool
	Role        values.Contract
	Contract    values.Contract
}

type typed struct {
	Text    string `json:"text"`
	Entered bool   `json:"entered"`
}

type result struct {
	Process string  `json:"process"`
	Code    *int32  `json:"code,omitempty"`
	Reason  *string `json:"reason,omitempty"`
	Outcome *string `json:"outcome,omitempty"`
}

func (Encoding) Serve(requester loader.Requester, request loader.Request) (outcome []byte, answered bool) {
	var given arguments

	if json.Unmarshal(request.Payload, &given) != nil {
		return values.Encoded(values.Invalid), true
	}

	switch {
	case request.Service == programService:
		return answeredLater(requester.ForwardToProgram(given.Program))

	case request.Operation == "Replace":
		return answeredLater(requester.StartReplacing(given.Instance, given.Artifact))
	}

	return encoded(perform(requester, request, given)), true
}

func answeredLater(refused error) (outcome []byte, answered bool) {
	if refused == nil {
		return nil, false
	}

	return values.Encoded(refused), true
}

func encoded(value output, err error) []byte {
	if err != nil {
		return values.Encoded(err)
	}

	return values.Encode(output{"ok": value})
}

func perform(requester loader.Requester, request loader.Request, given arguments) (output, error) {
	switch request.Operation {
	case "Inspect":
		stage, err := requester.Inspect(given.Artifact)
		return output{"module": stage.Module, "manifest": stage.Manifest}, err

	case "Load":
		stage, err := requester.Load(given.Artifact)
		return output{"module": stage.Module}, err

	case "Activate":
		instance, err := requester.Activate(given.Module)
		return output{"instance": instance}, err

	case "Require":
		instance, err := requester.Require(given.Role)
		return output{"instance": instance}, err

	case "Locate":
		process, err := requester.Locate(given.Instance)
		return output{"process": process}, err

	case "Deactivate":
		return output{}, requester.Deactivate(given.Instance)

	case "Unload":
		return output{}, requester.Unload(given.Module)

	case "ListReleases":
		return output{"contracts": requester.ListReleases()}, nil

	case "GetRelease":
		release, err := requester.GetRelease(given.Contract)
		return output{"bundle": release.Bundle}, err

	case "Open":
		process, err := requester.Open(given.Application)
		return output{"process": process}, err

	case "Show":
		return output{}, requester.Show(given.Process)

	case "Input":
		return output{}, requester.Input(given.Process, given.Text, given.Entered)

	case "Launch":
		process, err := requester.Launch(given.Program, request.Payload)
		return output{"process": process}, err

	case "Cancel":
		return output{}, requester.Cancel(given.Process)
	}

	return output{}, values.Denied
}

func (Encoding) Replaced(successor string, failure error) []byte {
	return encoded(output{"replacement": successor}, failure)
}

func (Encoding) Input(text string, entered bool) []byte {
	return values.Encode(typed{Text: text, Entered: entered})
}

func (Encoding) Finish(process string, outcome []byte) []byte {
	var answered struct{ Code *int32 }

	finished := result{Process: process}
	payload, err := values.Decode(outcome)

	switch cause := err.(type) {
	case values.Ending:
		finished.Outcome = new(cause.Error())
	case values.Reason:
		finished.Reason = new(cause.Error())
	default:
		_ = json.Unmarshal(payload, &answered)
		finished.Code = answered.Code
	}

	return values.Encode(finished)
}

func (Encoding) Record(category, detail string) []byte {
	return values.Encode(output{"category": category, "detail": detail})
}

func (Encoding) IsRecord(payload []byte) bool {
	var fields map[string]json.RawMessage

	return json.Unmarshal(payload, &fields) == nil && fields != nil
}
