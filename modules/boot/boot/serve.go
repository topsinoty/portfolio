package boot

import (
	"encoding/json"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type arguments struct {
	Instance string           `json:"instance" validate:"required"`
	Module   string           `json:"module" validate:"required"`
	Process  string           `json:"process" validate:"required"`
	Artifact *[]byte          `json:"artifact" validate:"required"`
	Role     *values.Contract `json:"role" validate:"required"`
	Contract *values.Contract `json:"contract" validate:"required"`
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

	_ = json.Unmarshal(asked.Payload, &given)

	var (
		value   any
		failure values.Failure
	)

	switch {
	case asked.Service == loader.Program:
		if failure = boot.loader.Run(asked, system); !failure.Failed {
			return failure
		}
	case asked.Operation == "Launch":
		value, failure = keyed("process")(boot.loader.Launch(asked.Payload, system))
	case asked.Operation == "Replace":
		if failure = boot.replace(asked.Call, given, system); !failure.Failed {
			return failure
		}
	default:
		value, failure = boot.answer(asked.Operation, given, system)
	}

	return reply(asked.Call, value, failure, system)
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

	if input.Validate.StructPartial(given, "Instance", "Artifact") != nil {
		return values.Rejected(values.Invalid)
	}

	return boot.loader.Replace(given.Instance, *given.Artifact, waiter, deadline, system)
}
