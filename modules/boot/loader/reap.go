package loader

import (
	"encoding/json"
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type finished struct {
	Process string  `json:"process"`
	Code    *int32  `json:"code,omitempty"`
	Reason  *string `json:"reason,omitempty"`
	Outcome *string `json:"outcome,omitempty"`
}

func (unpublished *unpublished) reap() (moved bool, refused error) {
	for _, found := range unpublished.processes {
		refused = errors.Join(refused, unpublished.collectOutcomes(found))

		if unpublished.isDone(found) {
			refused = errors.Join(refused, unpublished.stop(found))
		}

		unpublished.report(found)

		if found.outcome != nil && !found.resultSent {
			found.resultSent = !errors.Is(unpublished.sendResult(found), values.Exhausted)
			moved = moved || found.resultSent
		}
	}

	removed := unpublished.removeWhere(func(found *unpublishedProcess) bool {
		return unpublished.hasEnded(found) && (found.outcome == nil || found.resultSent)
	})

	return moved || removed, refused
}

func (unpublished *unpublished) isDone(found *unpublishedProcess) bool {
	if !found.hasOwner() {
		return false
	}

	_, orphaned := hasEnded(unpublished.kernel, found.owner)

	return orphaned || found.outcome != nil
}

func (unpublished *unpublished) sendResult(launched *unpublishedProcess) error {
	for _, launcher := range unpublished.processes {
		if launcher.process != launched.owner || launcher.origin != asWindow || unpublished.hasEnded(launcher) {
			continue
		}

		return unpublished.send(launcher, values.Request{
			Service:   applicationService,
			Operation: "Finish",
			Payload:   values.Encode(resultOf(launched)),
		})
	}

	return nil
}

func resultOf(launched *unpublishedProcess) finished {
	var decoded struct {
		Code *int32 `json:"code"`
	}

	result := finished{Process: launched.process}
	output, err := values.Decode(launched.outcome)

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
