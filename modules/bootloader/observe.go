package main

import (
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
)

const (
	journalRole    = "os.journal#Journal"
	displayManager = "os.displaymanager#DisplayManager"
	supervisorRole = "os.supervisor#Supervisor"
	lastTick       = 1 << 53
)

var empty = []byte("{}")

func role(requested plan, service string) values.Contract {
	for _, found := range requested.roles {
		if found.Service == service {
			return found
		}
	}
	return values.Contract{}
}

func (boot *controller) call(role values.Contract, operation string, input []byte, system System) (json.RawMessage, values.Failure) {
	var output json.RawMessage
	now, failure := system.Now()
	if failure.Failed {
		return output, failure
	}
	if now > lastTick || boot.profile.transitionTicks > lastTick-now {
		return output, values.Rejected(values.Invalid)
	}
	deadline := now + boot.profile.transitionTicks
	instance, failure := boot.loader.Require(role, system)
	if failure.Failed {
		return output, failure
	}
	process, failure := boot.loader.Locate(instance)
	if failure.Failed {
		return output, failure
	}
	request := values.Request{Service: role.Service, Operation: operation, Payload: input}
	call, failure := system.Invoke(process, request)
	for !failure.Failed {
		result, taken, refused := system.Take(call)
		if taken {
			return values.Decode(result)
		}
		now, failure = system.Now()
		switch {
		case refused.Failed:
			failure = refused
		case !failure.Failed && now >= deadline:
			failure = system.Abandon(call)
		case !failure.Failed:
			_, failure = boot.run(boot.profile.capacity.Budget, system)
		}
	}
	return output, failure
}

func (boot *controller) observe(category, detail string, system System) values.Failure {
	if boot.journal.Service == "" {
		return values.Failure{}
	}
	_, failure := boot.call(boot.journal, "Record", values.Encode(map[string]string{"category": category, "detail": detail}), system)
	return failure
}

func (boot *controller) openDesktop(system System) values.Failure {
	if boot.desktop.Service == "" {
		return values.Failure{}
	}
	_, failure := boot.call(boot.desktop, "OpenDesktop", empty, system)
	return failure
}

func (boot *controller) investigate(system System) values.Failure {
	if boot.supervisor.Service == "" {
		return values.Failure{}
	}
	_, failure := boot.call(boot.supervisor, "Investigate", empty, system)
	return failure
}

func (boot *controller) report(system System) {
	faults := boot.faults
	boot.faults = []string{}
	if boot.journal.Service == "" {
		return
	}
	for _, module := range faults {
		detail := map[string]string{"category": "program", "detail": module + " faulted and was stopped"}
		if _, failure := boot.call(boot.journal, "Record", values.Encode(detail), system); failure.Failed {
			boot.missed++
		}
	}
}

func (boot *controller) deliver(operation string, input []byte, system System) ([]byte, values.Failure) {
	if boot.epoch == "" {
		return []byte{}, values.Rejected(values.Closed)
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(input, &fields) != nil || fields == nil || operation == "OpenDesktop" {
		return []byte{}, values.Rejected(values.Invalid)
	}
	if boot.desktop.Service == "" {
		return []byte{}, values.Rejected(values.Missing)
	}
	return boot.call(boot.desktop, operation, input, system)
}

func (boot *controller) advance(budget uint64, system System) (bool, values.Failure) {
	if boot.investigate(system).Failed {
		boot.missed++
	}
	boot.report(system)
	return boot.run(budget, system)
}
