package boot

import (
	"encoding/json"
	"errors"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

func (live *epoch) advance(budget uint64) (bool, error) {
	_, _ = live.call(live.supervisor, "Investigate", empty)

	live.report()
	more, err := live.run(budget)
	live.finish()

	return more, err
}

func (live *epoch) run(budget uint64) (bool, error) {
	now, err := live.system.Now()

	if err != nil {
		return false, err
	}

	deadline := values.Saturating(now, budget)

	for {
		ready, err := live.system.Run(budget)

		if err != nil {
			return false, err
		}

		served, err := live.serveAll()

		if err != nil {
			return false, err
		}

		moved, err := live.settle(now)

		if err != nil || !ready && !served && !moved {
			return false, err
		}

		if now, err = live.system.Now(); err != nil || now >= deadline {
			return true, err
		}
	}
}

func (live *epoch) settle(now uint64) (bool, error) {
	if err := live.loader.Sweep(); err != nil {
		return false, err
	}

	for _, module := range live.loader.Faulted() {
		live.faults = append(live.faults, module+" faulted and was stopped")
	}

	finished, err := live.loader.Finished()
	live.finished = append(live.finished, finished...)

	if err != nil {
		return false, err
	}

	settled, err := live.loader.Settle(now)

	for _, found := range settled {
		if found.Waiter == "" {
			continue
		}

		err = errors.Join(err, live.reply(found.Waiter, replacement(found), found.Err))
	}

	return len(settled) > 0 || len(finished) > 0, err
}

func replacement(settled loader.Settled) map[string]string {
	return map[string]string{"replacement": settled.Replacement}
}

func (live *epoch) report() {
	faults := live.faults
	live.faults = []string{}

	for _, fault := range faults {
		live.observe("program", fault)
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

func (live *epoch) finish() {
	finished := live.finished

	live.finished = []loader.Launched{}

	for _, found := range finished {
		_, _ = live.call(live.desktop, "Finish", values.Encode(resulting(found)))
	}
}
