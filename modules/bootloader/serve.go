package main

import (
	"encoding/json"

	"topsinoty.com/modules/bootloader/kernel"
)

type contractFields struct {
	Service string `json:"service"`
	Version string `json:"version"`
	Pin     string `json:"pin"`
}

type arguments struct {
	Target   string  `json:"target"`
	Process  string  `json:"process"`
	Entry    string  `json:"entry"`
	Grant    string  `json:"grant"`
	Resource string  `json:"resource"`
	Lease    string  `json:"lease"`
	Instance string  `json:"instance"`
	Module   string  `json:"module"`
	Amount   *uint64 `json:"amount"`
	Artifact *[]byte `json:"artifact"`
	Right    *struct {
		Subject string `json:"subject"`
		Target  string `json:"target"`
		Action  string `json:"action"`
	} `json:"right"`
	Role     *contractFields `json:"role"`
	Contract *contractFields `json:"contract"`
}

func reference(given *contractFields) (kernel.Contract, kernel.Failure) {
	if given == nil || given.Service == "" || given.Version == "" || given.Pin == "" {
		return kernel.Contract{}, kernel.Rejected(kernel.Invalid)
	}
	return kernel.Contract{Service: given.Service, Version: given.Version, Pin: given.Pin}, kernel.Failure{}
}

func field(text string) (string, kernel.Failure) {
	if text == "" {
		return text, kernel.Rejected(kernel.Invalid)
	}
	return text, kernel.Failure{}
}

func blob(artifact *[]byte) ([]byte, kernel.Failure) {
	if artifact == nil {
		return []byte{}, kernel.Rejected(kernel.Invalid)
	}
	return *artifact, kernel.Failure{}
}

func (boot *controller) serve(delivery kernel.Delivery, platform kernel.Platform) kernel.Failure {
	var given arguments
	_ = json.Unmarshal(delivery.Payload, &given)
	if delivery.Service == "os.loader#Loader" && delivery.Operation == "Replace" {
		failure := boot.replace(delivery, given, platform)
		if !failure.Failed {
			return failure
		}
		return boot.reply(delivery.Thread, struct{}{}, failure, platform)
	}
	value, failure := boot.handle(delivery, given, platform)
	return boot.reply(delivery.Thread, value, failure, platform)
}

func (boot *controller) reply(thread string, value any, failure kernel.Failure, platform kernel.Platform) kernel.Failure {
	payload := kernel.Encoded(failure)
	if !failure.Failed {
		payload = kernel.Encode(map[string]any{"ok": value})
	}
	epoch, failed := boot.kernel.Epoch()
	if failed.Failed {
		return failed
	}
	return epoch.Answer(thread, payload, platform)
}

func (boot *controller) replace(delivery kernel.Delivery, given arguments, platform kernel.Platform) kernel.Failure {
	now, failure := platform.Now()
	if failure.Failed {
		return failure
	}
	deadline := kernel.Saturating(now, boot.profile.transitionTicks)
	instance, failure := field(given.Instance)
	if failure.Failed {
		return failure
	}
	artifact, failure := blob(given.Artifact)
	if failure.Failed {
		return failure
	}
	epoch, failure := boot.kernel.Epoch()
	if failure.Failed {
		return failure
	}
	return boot.loader.Replace(instance, artifact, delivery.Thread, deadline, epoch, platform)
}
