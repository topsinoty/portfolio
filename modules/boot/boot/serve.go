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

func (boot *Controller) serveAll(system System) (bool, error) {
	served := false

	for {
		asked, waiting, err := system.Receive()

		if err != nil || !waiting {
			return served, err
		}

		served = true

		if err := boot.serve(asked, system); err != nil {
			return served, err
		}
	}
}

func (boot *Controller) serve(asked values.Asked, system System) error {
	var given arguments

	if json.Unmarshal(asked.Payload, &given) != nil {
		return reply(asked.Call, nil, values.Invalid, system)
	}

	var err error

	switch {
	case asked.Service == loader.Program:
		err = boot.loader.Run(asked, system)
	case asked.Operation == "Replace":
		err = boot.replace(asked.Call, given, system)
	default:
		value, err := boot.answer(asked, given, system)

		return reply(asked.Call, value, err, system)
	}

	if err != nil {
		return reply(asked.Call, nil, err, system)
	}

	return err
}

func (boot *Controller) answer(asked values.Asked, given arguments, system System) (any, error) {
	switch asked.Operation {
	case "Require":
		instance, err := boot.loader.Require(given.Role, system)
		return output{"instance": instance}, err

	case "ListReleases":
		return output{"contracts": boot.loader.Releases()}, nil

	case "GetRelease":
		bundle, err := boot.loader.Bundle(given.Contract)
		return output{"bundle": bundle}, err

	case "Locate":
		process, err := boot.loader.Locate(given.Instance)
		return output{"process": process}, err

	case "Deactivate":
		return output{}, boot.loader.Deactivate(given.Instance, system)

	case "Cancel":
		module, err := boot.loader.Cancel(given.Process, system)

		if err == nil {
			boot.faults = append(boot.faults, module+" was stopped before it ended")
		}

		return output{}, err

	case "Activate":
		instance, err := boot.loader.Activate(given.Module, system)
		return output{"instance": instance}, err

	case "Unload":
		return output{}, boot.loader.Unload(given.Module)

	case "Inspect":
		module, manifest, _, err := boot.loader.Inspect(given.Artifact)
		return output{"module": module, "manifest": manifest}, err

	case "Launch":
		process, err := boot.loader.Launch(asked.Payload, system)
		return output{"process": process}, err

	case "Load":
		module, err := boot.loader.Load(given.Artifact)
		return output{"module": module}, err
	}

	return output{}, values.Denied
}

func reply(call string, value any, err error, system System) error {
	payload := values.Encoded(err)

	if err == nil {
		payload = values.Encode(map[string]any{"ok": value})
	}

	return system.Answer(call, payload)
}

func (boot *Controller) replace(waiter string, given arguments, system System) error {
	now, err := system.Now()

	if err != nil {
		return err
	}

	deadline := values.Saturating(now, boot.profile.Clock.TransitionTicks)

	return boot.loader.Replace(given.Instance, given.Artifact, waiter, deadline, system)
}
