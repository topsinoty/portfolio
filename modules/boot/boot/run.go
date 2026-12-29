package boot

import (
	"encoding/json"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

func (boot *Controller) Advance(budget uint64, system System) (bool, values.Failure) {
	_, _ = boot.call(boot.supervisor, "Investigate", empty, system)

	boot.report(system)
	more, failure := boot.run(budget, system)
	boot.finish(system)

	return more, failure
}

func (boot *Controller) run(budget uint64, system System) (bool, values.Failure) {
	now, failure := system.Now()

	if failure.Failed {
		return false, failure
	}

	deadline := values.Saturating(now, budget)

	for {
		ready, failure := system.Run(budget)

		if failure.Failed {
			return false, failure
		}

		served, failure := boot.serveAll(system)

		if failure.Failed {
			return false, failure
		}

		moved, failure := boot.settle(now, system)

		if failure.Failed || !ready && !served && !moved {
			return false, failure
		}

		if now, failure = system.Now(); failure.Failed || now >= deadline {
			return true, failure
		}
	}
}

func (boot *Controller) settle(now uint64, system System) (bool, values.Failure) {
	if failure := boot.loader.Sweep(system); failure.Failed {
		return false, failure
	}

	for _, module := range boot.loader.Faulted(system) {
		boot.faults = append(boot.faults, module+" faulted and was stopped")
	}

	finished, failure := boot.loader.Finished(system)
	boot.finished = append(boot.finished, finished...)

	if failure.Failed {
		return false, failure
	}

	settled, failure := boot.loader.Settle(now, system)

	if failure.Failed {
		return false, failure
	}

	for _, found := range settled {
		if found.Waiter == "" {
			continue
		}

		if failure := reply(found.Waiter, replacement(found), found.Failure, system); failure.Failed {
			return false, failure
		}
	}

	return len(settled) > 0 || len(finished) > 0, values.Failure{}
}

func replacement(settled loader.Settled) map[string]string {
	return map[string]string{"replacement": settled.Replacement}
}

func (boot *Controller) report(system System) {
	faults := boot.faults
	boot.faults = []string{}

	for _, fault := range faults {
		boot.observe("program", fault, system)
	}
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

	text := failure.String()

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

func (boot *Controller) finish(system System) {
	finished := boot.finished

	boot.finished = []loader.Launched{}

	for _, found := range finished {
		_, _ = boot.call(boot.desktop, "Finish", values.Encode(resulting(found)), system)
	}
}

func (boot *Controller) Shutdown(epoch string, system System) values.Failure {
	if boot.epoch == "" || boot.epoch != epoch {
		return values.Rejected(values.Closed)
	}

	boot.unwind(system)

	if boot.quarantined {
		return values.Rejected(values.Busy)
	}

	return values.Failure{}
}

func (boot *Controller) unwind(system System) {
	boot.quarantined = boot.loader.Drain(system).Failed || boot.quarantined

	boot.desktop = values.Contract{}
	boot.supervisor = values.Contract{}
	boot.journal = values.Contract{}

	boot.faults = []string{}
	boot.finished = []loader.Launched{}

	boot.quarantined = system.Halt(boot.epoch).Failed || boot.quarantined
	boot.epoch = ""
}
