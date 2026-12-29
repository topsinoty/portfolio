package boot

import (
	"encoding/json"
	"errors"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

func (boot *Controller) Advance(budget uint64, system System) (bool, error) {
	_, _ = boot.call(boot.supervisor, "Investigate", empty, system)

	boot.report(system)
	more, err := boot.run(budget, system)
	boot.finish(system)

	return more, err
}

func (boot *Controller) run(budget uint64, system System) (bool, error) {
	now, err := system.Now()

	if err != nil {
		return false, err
	}

	deadline := values.Saturating(now, budget)

	for {
		ready, err := system.Run(budget)

		if err != nil {
			return false, err
		}

		served, err := boot.serveAll(system)

		if err != nil {
			return false, err
		}

		moved, err := boot.settle(now, system)

		if err != nil || !ready && !served && !moved {
			return false, err
		}

		if now, err = system.Now(); err != nil || now >= deadline {
			return true, err
		}
	}
}

func (boot *Controller) settle(now uint64, system System) (bool, error) {
	if err := boot.loader.Sweep(system); err != nil {
		return false, err
	}

	for _, module := range boot.loader.Faulted(system) {
		boot.faults = append(boot.faults, module+" faulted and was stopped")
	}

	finished, err := boot.loader.Finished(system)
	boot.finished = append(boot.finished, finished...)

	if err != nil {
		return false, err
	}

	settled, err := boot.loader.Settle(now, system)

	for _, found := range settled {
		if found.Waiter == "" {
			continue
		}

		err = errors.Join(err, reply(found.Waiter, replacement(found), found.Err, system))
	}

	return len(settled) > 0 || len(finished) > 0, err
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
		Code *int32 `json:"code"`
	}

	result := programResult{Process: ended.Process}
	output, err := values.Decode(ended.Outcome)

	switch cause := err.(type) {
	case values.Ending:
		result.Outcome = new(cause.Error())
	case values.Reason:
		result.Reason = new(cause.Error())
	default:
		_ = json.Unmarshal(output, &decoded)
		result.Code = decoded.Code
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

func (boot *Controller) Shutdown(epoch string, system System) error {
	if boot.epoch == "" || boot.epoch != epoch {
		return values.Closed
	}

	boot.unwind(system)

	if boot.quarantined {
		return values.Busy
	}

	return nil
}

func (boot *Controller) unwind(system System) {
	drained := boot.loader.Drain(system)

	boot.desktop = values.Contract{}
	boot.supervisor = values.Contract{}
	boot.journal = values.Contract{}

	boot.faults = []string{}
	boot.finished = []loader.Launched{}

	halted := system.Halt(boot.epoch)
	boot.quarantined = boot.quarantined || drained != nil || halted != nil
	boot.epoch = ""
}
