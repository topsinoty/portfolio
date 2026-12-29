package wire

import (
	"math"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

type (
	Unit  = cm.Result[types.Error, struct{}, types.Error]
	Named = cm.Result[string, types.ID, types.Error]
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

func Refusal(failure values.Failure) types.Error {
	if failure.Interrupted {
		return types.ErrorInterrupted(types.Interrupted{Outcome: types.Outcome(failure.Ending)})
	}

	return types.ErrorRejected(types.Rejected{Reason: types.Reason(failure.Reason)})
}

func Rejected(reason types.Reason) *types.Error {
	found := types.ErrorRejected(types.Rejected{Reason: reason})

	return &found
}

func Finished(failure values.Failure) Unit {
	if failure.Failed {
		return cm.Err[Unit](Refusal(failure))
	}

	return cm.OK[Unit](struct{}{})
}

func Identified(id string, failure values.Failure) Named {
	if failure.Failed {
		return cm.Err[Named](Refusal(failure))
	}

	return cm.OK[Named](types.ID(id))
}

func Counted(amount types.Amount) int {
	return int(min(amount, math.MaxInt))
}

func Names(ids types.Ids) []string {
	var found []string

	for _, id := range cm.List[types.ID](ids).Slice() {
		found = append(found, string(id))
	}

	return found
}

func Ids(names []string) types.Ids {
	var found []types.ID

	for _, name := range names {
		found = append(found, types.ID(name))
	}

	return types.Ids(cm.ToList(found))
}

func ID(result Named) (string, values.Failure) {
	if failure := result.Err(); failure != nil {
		return "", Failed(failure)
	}

	return string(*result.OK()), values.Failure{}
}

func FromContract(given types.Contract) values.Contract {
	return values.Contract{
		Pin:     string(given.Pin),
		Service: string(given.Service),
		Version: string(given.Version),
	}
}

func ToContract(given values.Contract) types.Contract {
	return types.Contract{
		Pin:     types.ID(given.Pin),
		Service: types.ID(given.Service),
		Version: types.ID(given.Version),
	}
}

func FromLimits(given types.Limits) values.Limits {
	return values.Limits{
		MemoryBytes:      uint64(given.MemoryBytes),
		Threads:          Counted(given.Threads),
		OutstandingCalls: Counted(given.OutstandingCalls),
	}
}

func ToLimits(given values.Limits) types.Limits {
	return types.Limits{
		MemoryBytes:      types.Amount(given.MemoryBytes),
		Threads:          types.Amount(given.Threads),
		OutstandingCalls: types.Amount(given.OutstandingCalls),
	}
}

func FromNeeds(given types.Needs) []values.Need {
	var needs []values.Need

	for _, need := range cm.List[types.Need](given).Slice() {
		needs = append(needs, values.Need{Target: string(need.Target), Action: string(need.Action)})
	}

	return needs
}

func ToNeeds(given []values.Need) types.Needs {
	var needs []types.Need

	for _, need := range given {
		needs = append(needs, types.Need{Target: types.ID(need.Target), Action: types.ID(need.Action)})
	}

	return types.Needs(cm.ToList(needs))
}
