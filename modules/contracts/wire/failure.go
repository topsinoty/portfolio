package wire

import (
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

func Failed(found *types.Error) values.Failure {
	if found == nil {
		return values.Failure{}
	}

	if rejected := found.Rejected(); rejected != nil {
		return values.Rejected(values.Reason(rejected.Reason))
	}

	return values.Interrupted(values.Ending(found.Interrupted().Outcome))
}

func Refusal(failure values.Failure) *types.Error {
	switch {
	case !failure.Failed:
		return nil
	case failure.Interrupted:
		return Interrupted(types.Outcome(failure.Ending))
	}

	return Rejected(types.Reason(failure.Reason))
}

func Rejected(reason types.Reason) *types.Error {
	found := types.ErrorRejected(types.Rejected{Reason: reason})

	return &found
}

func Interrupted(outcome types.Outcome) *types.Error {
	found := types.ErrorInterrupted(types.Interrupted{Outcome: outcome})

	return &found
}

func RefusedAs(failure *types.Error, reason types.Reason) bool {
	return Failed(failure) == values.Rejected(values.Reason(reason))
}

func Described(failure *types.Error) string {
	found := Failed(failure)

	if found.Interrupted {
		return "interrupted " + found.String()
	}

	return "refused " + found.String()
}
