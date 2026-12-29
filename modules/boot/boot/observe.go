package boot

import (
	"encoding/json"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

const (
	journalRole    = "os.journal#Journal"
	displayManager = "os.displaymanager#DisplayManager"
	supervisorRole = "os.supervisor#Supervisor"
	lastTick       = 1 << 53
)

var empty = []byte("{}")

func role(requested Plan, service string) values.Contract {
	for _, found := range requested.Roles {
		if found.Service == service {
			return found
		}
	}

	return values.Contract{}
}

func (boot *Controller) call(
	role values.Contract,
	operation string,
	input []byte,
	system System,
) (json.RawMessage, values.Failure) {
	var output json.RawMessage

	now, failure := system.Now()

	if failure.Failed {
		return output, failure
	}

	if now > lastTick || boot.profile.Clock.TransitionTicks > lastTick-now {
		return output, values.Rejected(values.Invalid)
	}

	deadline := now + boot.profile.Clock.TransitionTicks

	instance, failure := boot.loader.Require(role, system)

	if failure.Failed {
		return output, failure
	}

	process, failure := boot.loader.Locate(instance)

	if failure.Failed {
		return output, failure
	}

	request := values.Request{
		Service:   role.Service,
		Operation: operation,
		Payload:   input,
	}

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
			_, failure = boot.run(boot.profile.Clock.InterruptTicks, system)
		}
	}

	return output, failure
}

type entry struct {
	Category string `json:"category"`
	Detail   string `json:"detail"`
}

func (boot *Controller) observe(category, detail string, system System) values.Failure {
	if boot.journal.Service == "" {
		return values.Failure{}
	}

	recorded := values.Encode(entry{Category: category, Detail: detail})
	_, failure := boot.call(boot.journal, "Record", recorded, system)

	return failure
}

func (boot *Controller) openDesktop(system System) values.Failure {
	if boot.desktop.Service == "" {
		return values.Failure{}
	}

	_, failure := boot.call(boot.desktop, "OpenDesktop", empty, system)

	return failure
}

func (boot *Controller) investigate(system System) values.Failure {
	if boot.supervisor.Service == "" {
		return values.Failure{}
	}

	_, failure := boot.call(boot.supervisor, "Investigate", empty, system)

	return failure
}

func (boot *Controller) report(system System) {
	faults := boot.faults
	boot.faults = []string{}

	for _, fault := range faults {
		_ = boot.observe("program", fault, system)
	}
}

func (boot *Controller) Deliver(operation string, input []byte, system System) ([]byte, values.Failure) {
	if boot.epoch == "" {
		return []byte{}, values.Rejected(values.Closed)
	}

	var fields map[string]json.RawMessage

	reserved := operation == "OpenDesktop" || operation == "Finish"

	if json.Unmarshal(input, &fields) != nil || fields == nil || reserved {
		return []byte{}, values.Rejected(values.Invalid)
	}

	if boot.desktop.Service == "" {
		return []byte{}, values.Rejected(values.Missing)
	}

	return boot.call(boot.desktop, operation, input, system)
}

func (boot *Controller) Advance(budget uint64, system System) (bool, values.Failure) {
	_ = boot.investigate(system)
	boot.report(system)
	more, failure := boot.run(budget, system)
	boot.finish(system)

	return more, failure
}

type programResult struct {
	Process string  `json:"process"`
	Code    *int32  `json:"code,omitempty"`
	Reason  *string `json:"reason,omitempty"`
	Outcome *string `json:"outcome,omitempty"`
}

func resulting(ended loader.Launched) programResult {
	var decoded struct {
		Ok struct {
			Code *int32 `json:"code"`
		} `json:"ok"`
	}

	result := programResult{Process: ended.Process}
	_, failure := values.Decode(ended.Outcome)

	text := reasonOf(failure)

	switch {
	case failure.Interrupted:
		result.Outcome = &text
	case failure.Failed:
		result.Reason = &text
	case json.Unmarshal(ended.Outcome, &decoded) == nil:
		result.Code = decoded.Ok.Code
	}

	return result
}

func reasonOf(failure values.Failure) string {
	if failure.Interrupted {
		return failure.Ending.String()
	}

	return failure.Reason.String()
}

func (boot *Controller) finish(system System) {
	finished := boot.finished

	boot.finished = []loader.Launched{}

	if boot.desktop.Service == "" {
		return
	}

	for _, found := range finished {
		_, _ = boot.call(boot.desktop, "Finish", values.Encode(resulting(found)), system)
	}
}
