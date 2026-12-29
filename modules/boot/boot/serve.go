package boot

import (
	"encoding/json"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type contractFields struct {
	Service string `json:"service"`
	Version string `json:"version"`
	Pin     string `json:"pin"`
}

type arguments struct {
	Instance string          `json:"instance"`
	Module   string          `json:"module"`
	Process  string          `json:"process"`
	Artifact *[]byte         `json:"artifact"`
	Role     *contractFields `json:"role"`
	Contract *contractFields `json:"contract"`
}

func reference(given *contractFields) (values.Contract, values.Failure) {
	if given == nil || given.Service == "" || given.Version == "" || given.Pin == "" {
		return values.Contract{}, values.Rejected(values.Invalid)
	}

	return values.Contract{
		Service: given.Service,
		Version: given.Version,
		Pin:     given.Pin,
	}, values.Failure{}
}

func field(text string) (string, values.Failure) {
	if text == "" {
		return text, values.Rejected(values.Invalid)
	}

	return text, values.Failure{}
}

func blob(artifact *[]byte) ([]byte, values.Failure) {
	if artifact == nil {
		return []byte{}, values.Rejected(values.Invalid)
	}

	return *artifact, values.Failure{}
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

	deadline := values.Saturating(now, boot.profile.transitionTicks)

	instance, failure := field(given.Instance)

	if failure.Failed {
		return failure
	}

	artifact, failure := blob(given.Artifact)

	if failure.Failed {
		return failure
	}

	return boot.loader.Replace(instance, artifact, waiter, deadline, system)
}
