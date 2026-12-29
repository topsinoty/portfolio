package wire

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

func received(found *types.Error) error {
	if found == nil {
		return nil
	}

	if rejected := found.Rejected(); rejected != nil {
		return values.Reason(rejected.Reason)
	}

	return values.Ending(found.Interrupted().Outcome)
}

func sent(err error) types.Error {
	if ending, interrupted := errors.AsType[values.Ending](err); interrupted {
		return types.ErrorInterrupted(types.Interrupted{Outcome: types.Outcome(ending)})
	}

	reason, _ := errors.AsType[values.Reason](err)

	return types.ErrorRejected(types.Rejected{Reason: types.Reason(reason)})
}

func Described(err error) string {
	if ending, interrupted := errors.AsType[values.Ending](err); interrupted {
		return "interrupted " + ending.Error()
	}

	return "refused " + err.Error()
}
