package boot

import (
	"encoding/json"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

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
