//go:build tinygo.wasm

package caller

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

type Caller struct {
	Process string
	roles   []string
}

func Current() (Caller, *types.Error) {
	origin := process.Origin()

	if failure := origin.Err(); failure != nil {
		return Caller{}, failure
	}

	found := Caller{Process: string(origin.OK().Process)}

	for _, role := range cm.List[types.ID](origin.OK().Roles).Slice() {
		found.roles = append(found.roles, string(role))
	}

	return found, nil
}

func (caller Caller) Check(policy libauthpol.Policy, target, action string) *types.Error {
	if policy.Allows(caller.roles, target, action) {
		return nil
	}

	denied := types.ErrorRejected(types.Rejected{Reason: types.ReasonDenied})

	return &denied
}

func Allowed(policy libauthpol.Policy, target, action string) *types.Error {
	found, failure := Current()

	if failure != nil {
		return failure
	}

	return found.Check(policy, target, action)
}
