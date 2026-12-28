package main

import (
	"encoding/json"

	"topsinoty.com/modules/bootloader/kernel"
)

const (
	journalRole    = "os.journal#Journal"
	displayManager = "os.displaymanager#DisplayManager"
	supervisorRole = "os.supervisor#Supervisor"
	lastTick       = 1 << 53
)

var empty = []byte("{}")

func role(requested plan, service string) kernel.Contract {
	for _, found := range requested.roles {
		if found.Service == service {
			return found
		}
	}
	return kernel.Contract{}
}

func (boot *controller) call(role kernel.Contract, operation string, input []byte, platform kernel.Platform) (json.RawMessage, kernel.Failure) {
	var output json.RawMessage
	now, failure := platform.Now()
	if failure.Failed {
		return output, failure
	}
	if now > lastTick || boot.profile.transitionTicks > lastTick-now {
		return output, kernel.Rejected(kernel.Invalid)
	}
	deadline := now + boot.profile.transitionTicks
	epoch, failure := boot.kernel.Epoch()
	if failure.Failed {
		return output, failure
	}
	instance, failure := boot.loader.Require(role, epoch, platform)
	if failure.Failed {
		return output, failure
	}
	process, failure := boot.loader.Locate(instance)
	if failure.Failed {
		return output, failure
	}
	request := kernel.Request{Service: role.Service, Operation: operation, Payload: input}
	call, failure := epoch.Invoke(kernel.Controller, process, request, platform)
	for !failure.Failed {
		epoch, failure = boot.kernel.Epoch()
		if failure.Failed {
			break
		}
		if result, taken := epoch.Take(call); taken {
			return kernel.Decode(result)
		}
		now, failure = platform.Now()
		if !failure.Failed && now >= deadline {
			failure = epoch.Abandon(call)
		}
		if !failure.Failed {
			_, failure = boot.run(boot.profile.capacity.Budget, platform)
		}
	}
	return output, failure
}

func (boot *controller) observe(category, detail string, platform kernel.Platform) kernel.Failure {
	if boot.journal.Service == "" {
		return kernel.Failure{}
	}
	_, failure := boot.call(boot.journal, "Record", kernel.Encode(map[string]string{"category": category, "detail": detail}), platform)
	return failure
}

func (boot *controller) openDesktop(platform kernel.Platform) kernel.Failure {
	if boot.desktop.Service == "" {
		return kernel.Failure{}
	}
	_, failure := boot.call(boot.desktop, "OpenDesktop", empty, platform)
	return failure
}

func (boot *controller) investigate(platform kernel.Platform) kernel.Failure {
	if boot.supervisor.Service == "" {
		return kernel.Failure{}
	}
	_, failure := boot.call(boot.supervisor, "Investigate", empty, platform)
	return failure
}

func (boot *controller) report(platform kernel.Platform) {
	faults := boot.faults
	boot.faults = []string{}
	if boot.journal.Service == "" {
		return
	}
	for _, module := range faults {
		detail := map[string]string{"category": "program", "detail": module + " faulted and was stopped"}
		if _, failure := boot.call(boot.journal, "Record", kernel.Encode(detail), platform); failure.Failed {
			boot.missed++
		}
	}
}

func (boot *controller) deliver(operation string, input []byte, platform kernel.Platform) ([]byte, kernel.Failure) {
	if boot.epoch == "" {
		return []byte{}, kernel.Rejected(kernel.Closed)
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(input, &fields) != nil || fields == nil || operation == "OpenDesktop" {
		return []byte{}, kernel.Rejected(kernel.Invalid)
	}
	if boot.desktop.Service == "" {
		return []byte{}, kernel.Rejected(kernel.Missing)
	}
	return boot.call(boot.desktop, operation, input, platform)
}

func (boot *controller) advance(budget uint64, platform kernel.Platform) (bool, kernel.Failure) {
	if boot.investigate(platform).Failed {
		boot.missed++
	}
	boot.report(platform)
	return boot.run(budget, platform)
}
