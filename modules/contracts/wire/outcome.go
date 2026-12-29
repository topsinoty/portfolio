package wire

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

type (
	Unit             = cm.Result[types.Error, struct{}, types.Error]
	Named[T ~string] = cm.Result[string, T, types.Error]
	Blob             = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
	Code             = cm.Result[int32, int32, types.Error]
)

const (
	Success int32 = iota
	Refused
	Misused
)

func Take[Shape, T any](result cm.Result[Shape, T, types.Error]) (T, error) {
	var none T

	if failed := result.Err(); failed != nil {
		return none, received(failed)
	}

	return *result.OK(), nil
}

func Ended(result Unit) error {
	return received(result.Err())
}

func ID[T ~string](result Named[T]) (string, error) {
	id, err := Take(result)

	return string(id), err
}

func received(found *types.Error) error {
	if found == nil {
		return nil
	}

	if rejected := found.Rejected(); rejected != nil {
		return values.Reason(rejected.Reason)
	}

	return values.Ending(found.Interrupted().Outcome)
}

func Answer[R cm.AnyResult[Shape, T, types.Error], Shape, T any](found T, err error) R {
	if err != nil {
		return cm.Err[R](sent(err))
	}

	return cm.OK[R](found)
}

func Done(err error) Unit {
	return Answer[Unit](struct{}{}, err)
}

func Identified[T ~string](id string, err error) Named[T] {
	return Answer[Named[T]](T(id), err)
}

func sent(err error) types.Error {
	if reason, refused := values.Refusal(err); refused {
		return types.ErrorRejected(types.Rejected{Reason: types.Reason(reason)})
	}

	return types.ErrorInterrupted(types.Interrupted{Outcome: types.Outcome(values.Interruption(err))})
}

func Described(err error) string {
	if reason, refused := values.Refusal(err); refused {
		return "refused " + reason.Error()
	}

	return "interrupted " + values.Interruption(err).Error()
}
