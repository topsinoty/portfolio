package wire

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

type (
	Unit  = cm.Result[types.Error, struct{}, types.Error]
	Named = cm.Result[string, types.ID, types.Error]
	Blob  = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
	Code  = cm.Result[int32, int32, types.Error]
)

const (
	Success int32 = iota
	Refused
	Misused
)

func Take[Shape, T any](result cm.Result[Shape, T, types.Error]) (T, *types.Error) {
	var none T

	if failure := result.Err(); failure != nil {
		return none, failure
	}

	return *result.OK(), nil
}

func Got[Shape, T any](result cm.Result[Shape, T, types.Error]) (T, values.Failure) {
	found, failure := Take(result)

	return found, Failed(failure)
}

func Ended(result Unit) values.Failure {
	return Failed(result.Err())
}

func ID(result Named) (string, values.Failure) {
	id, failure := Got(result)

	return string(id), failure
}

func Answer[R cm.AnyResult[Shape, T, types.Error], Shape, T any](found T, failure *types.Error) R {
	if failure != nil {
		return cm.Err[R](*failure)
	}

	return cm.OK[R](found)
}

func Done(failure *types.Error) Unit {
	return Answer[Unit](struct{}{}, failure)
}

func Finished(failure values.Failure) Unit {
	return Done(Refusal(failure))
}

func Identified(id string, failure values.Failure) Named {
	return Answer[Named](types.ID(id), Refusal(failure))
}
