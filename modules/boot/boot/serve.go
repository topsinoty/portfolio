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

func (boot *Controller) serveAll(system System) (bool, values.Failure) {
	served := false

	for {
		asked, waiting, failure := system.Receive()

		if failure.Failed || !waiting {
			return served, failure
		}

		served = true

		if failure := boot.serve(asked, system); failure.Failed {
			return served, failure
		}
	}
}

func (boot *Controller) serve(asked values.Asked, system System) values.Failure {
	var given arguments

	if json.Unmarshal(asked.Payload, &given) != nil {
		return reply(asked.Call, nil, values.Rejected(values.Invalid), system)
	}

	var failure values.Failure

	switch {
	case asked.Service == loader.Program:
		failure = boot.loader.Run(asked, system)
	case asked.Operation == "Replace":
		failure = boot.replace(asked.Call, given, system)
	default:
		value, failure := boot.answer(asked, given, system)

		return reply(asked.Call, value, failure, system)
	}

	if failure.Failed {
		return reply(asked.Call, nil, failure, system)
	}

	return failure
}

func (boot *Controller) answer(asked values.Asked, given arguments, system System) (any, values.Failure) {
	switch asked.Operation {
	case "Require":
		instance, failure := boot.loader.Require(given.Role, system)
		return output{"instance": instance}, failure

	case "ListReleases":
		return output{"contracts": boot.loader.Releases()}, values.Failure{}

	case "GetRelease":
		bundle, failure := boot.loader.Bundle(given.Contract)
		return output{"bundle": bundle}, failure

	case "Locate":
		process, failure := boot.loader.Locate(given.Instance)
		return output{"process": process}, failure

	case "Deactivate":
		return output{}, boot.loader.Deactivate(given.Instance, system)

	case "Cancel":
		module, failure := boot.loader.Cancel(given.Process, system)

		if !failure.Failed {
			boot.faults = append(boot.faults, module+" was stopped before it ended")
		}

		return output{}, failure

	case "Activate":
		instance, failure := boot.loader.Activate(given.Module, system)
		return output{"instance": instance}, failure

	case "Unload":
		return output{}, boot.loader.Unload(given.Module)

	case "Inspect":
		module, manifest, _, failure := boot.loader.Inspect(given.Artifact)
		return output{"module": module, "manifest": manifest}, failure

	case "Launch":
		process, failure := boot.loader.Launch(asked.Payload, system)
		return output{"process": process}, failure

	case "Load":
		module, failure := boot.loader.Load(given.Artifact)
		return output{"module": module}, failure
	}

	return output{}, values.Rejected(values.Denied)
}

func reply(call string, value any, failure values.Failure, system System) values.Failure {
	payload := values.Encoded(failure)

	if !failure.Failed {
		payload = values.Encode(map[string]any{"ok": value})
	}

	return system.Answer(call, payload)
}

func (boot *Controller) replace(waiter string, given arguments, system System) values.Failure {
	now, failure := system.Now()

	if failure.Failed {
		return failure
	}

	deadline := values.Saturating(now, boot.profile.Clock.TransitionTicks)

	return boot.loader.Replace(given.Instance, given.Artifact, waiter, deadline, system)
}
