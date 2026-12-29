package boot

import (
	"encoding/json"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type output = map[string]any

type arguments struct {
	Instance string          `json:"instance"`
	Module   string          `json:"module"`
	Process  string          `json:"process"`
	Artifact []byte          `json:"artifact"`
	Role     values.Contract `json:"role"`
	Contract values.Contract `json:"contract"`
}

func (live *epoch) serveAll() (bool, error) {
	served := false

	for {
		asked, waiting, err := live.system.Receive()

		if err != nil || !waiting {
			return served, err
		}

		served = true

		if err := live.serve(asked); err != nil {
			return served, err
		}
	}
}

func (live *epoch) serve(asked values.Asked) error {
	var given arguments

	if json.Unmarshal(asked.Payload, &given) != nil {
		return live.reply(asked.Call, nil, values.Invalid)
	}

	var err error

	switch {
	case asked.Service == loader.Program:
		err = live.loader.Run(asked)
	case asked.Operation == "Replace":
		err = live.replace(asked.Call, given)
	default:
		value, err := live.answer(asked, given)

		return live.reply(asked.Call, value, err)
	}

	if err != nil {
		return live.reply(asked.Call, nil, err)
	}

	return nil
}

func (live *epoch) answer(asked values.Asked, given arguments) (any, error) {
	switch asked.Operation {
	case "Require":
		instance, err := live.loader.Require(given.Role)
		return output{"instance": instance}, err

	case "ListReleases":
		return output{"contracts": live.loader.Releases()}, nil

	case "GetRelease":
		bundle, err := live.loader.Bundle(given.Contract)
		return output{"bundle": bundle}, err

	case "Locate":
		process, err := live.loader.Locate(given.Instance)
		return output{"process": process}, err

	case "Deactivate":
		return output{}, live.loader.Deactivate(given.Instance)

	case "Cancel":
		module, err := live.loader.Cancel(given.Process)

		if err == nil {
			live.faults = append(live.faults, module+" was stopped before it ended")
		}

		return output{}, err

	case "Activate":
		instance, err := live.loader.Activate(given.Module)
		return output{"instance": instance}, err

	case "Unload":
		return output{}, live.loader.Unload(given.Module)

	case "Inspect":
		stage, err := live.loader.Inspect(given.Artifact)
		return output{"module": stage.Module, "manifest": stage.Manifest}, err

	case "Launch":
		process, err := live.loader.Launch(asked.Payload)
		return output{"process": process}, err

	case "Load":
		module, err := live.loader.Load(given.Artifact)
		return output{"module": module}, err
	}

	return output{}, values.Denied
}

func (live *epoch) reply(call string, value any, err error) error {
	payload := values.Encoded(err)

	if err == nil {
		payload = values.Encode(map[string]any{"ok": value})
	}

	return live.system.Answer(call, payload)
}

func (live *epoch) replace(waiter string, given arguments) error {
	now, err := live.system.Now()

	if err != nil {
		return err
	}

	deadline := values.Saturating(now, live.clock.TransitionTicks)

	return live.loader.Replace(given.Instance, given.Artifact, waiter, deadline)
}
