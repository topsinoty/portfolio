package loader

import (
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
)

type output map[string]any

func (loader *Loader) ServeRequests(now uint64) (served bool, err error) {
	for {
		if err := loader.withdrawDead(); err != nil {
			return served, err
		}

		asked, waiting, err := loader.kernel.Receive()

		if err != nil || !waiting {
			return served, err
		}

		served = true

		if err := loader.serve(asked, now); err != nil {
			return served, err
		}
	}
}

func (loader *Loader) serve(asked values.Asked, now uint64) error {
	if loader.closed {
		return loader.reply(asked.Call, nil, values.Closed)
	}

	result, err := loader.perform(asked, now)
	answeredLater := result == nil && err == nil

	if answeredLater {
		return nil
	}

	return loader.reply(asked.Call, result, err)
}

func (loader *Loader) reply(call string, result output, err error) error {
	payload := values.Encoded(err)

	if err == nil {
		payload = values.Encode(output{"ok": result})
	}

	return loader.kernel.Answer(call, payload)
}

func with[Request any](asked values.Asked, perform func(Request) (output, error)) (output, error) {
	var request Request

	if json.Unmarshal(asked.Payload, &request) != nil {
		return nil, values.Invalid
	}

	return perform(request)
}

func (loader *Loader) perform(asked values.Asked, now uint64) (output, error) {
	if asked.Service == programService {
		return with(asked, func(request struct{ Program string }) (output, error) {
			return nil, loader.runForCall(asked.Call, request.Program)
		})
	}

	switch asked.Operation {
	case "Inspect":
		return with(asked, func(request struct{ Artifact []byte }) (output, error) {
			stage, err := loader.staging.verify(request.Artifact)
			return output{"module": stage.Module, "manifest": stage.Manifest}, err
		})

	case "Load":
		return with(asked, func(request struct{ Artifact []byte }) (output, error) {
			stage, err := loader.staging.Load(request.Artifact)
			return output{"module": stage.Module}, err
		})

	case "Activate":
		return with(asked, func(request struct{ Module string }) (output, error) {
			instance, err := loader.activate(request.Module)
			return output{"instance": instance}, err
		})

	case "Locate":
		return with(asked, func(request struct{ Instance string }) (output, error) {
			process, err := loader.Locate(request.Instance)
			return output{"process": process}, err
		})

	case "Require":
		return with(asked, func(request struct{ Role values.Contract }) (output, error) {
			instance, err := loader.Require(request.Role)
			return output{"instance": instance}, err
		})

	case "Deactivate":
		return with(asked, func(request struct{ Instance string }) (output, error) {
			return output{}, loader.deactivate(request.Instance)
		})

	case "Unload":
		return with(asked, func(request struct{ Module string }) (output, error) {
			return output{}, loader.unload(request.Module)
		})

	case "Replace":
		return with(asked, func(request struct {
			Instance string
			Artifact []byte
		}) (output, error) {
			return nil, loader.replace(request.Instance, request.Artifact, asked.Call, now)
		})

	case "ListReleases":
		return with(asked, func(struct{}) (output, error) {
			return output{"contracts": loader.staging.releases()}, nil
		})

	case "GetRelease":
		return with(asked, func(request struct{ Contract values.Contract }) (output, error) {
			release, err := loader.staging.release(request.Contract)
			return output{"bundle": release.Bundle}, err
		})

	case "Open":
		return with(asked, func(request struct{ Application string }) (output, error) {
			process, err := loader.openWindow(asked.Caller, request.Application)
			return output{"process": process}, err
		})

	case "Show":
		return with(asked, func(request struct{ Process string }) (output, error) {
			return output{}, loader.showWindow(asked.Caller, request.Process)
		})

	case "Input":
		return with(asked, func(request struct {
			Process string
			Text    string
			Entered bool
		}) (output, error) {
			return output{}, loader.inputToWindow(asked.Caller, request.Process, request.Text, request.Entered)
		})

	case "Launch":
		return with(asked, func(request struct{ Program string }) (output, error) {
			process, err := loader.launchProgram(asked.Caller, request.Program, asked.Payload)
			return output{"process": process}, err
		})

	case "Cancel":
		return with(asked, func(request struct{ Process string }) (output, error) {
			return output{}, loader.cancel(asked.Caller, request.Process)
		})
	}

	return nil, values.Denied
}
