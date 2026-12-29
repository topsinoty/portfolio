//go:build tinygo.wasm

package caller

import (
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

type Caller struct {
	Process string
	roles   []string
}

func Current() (Caller, *types.Error) {
	origin, failure := wire.Take(process.Origin())

	return Caller{Process: string(origin.Process), roles: wire.Names(origin.Roles)}, failure
}

func (caller Caller) Check(policy libauthpol.Policy, target, action string) *types.Error {
	if policy.Allows(caller.roles, target, action) {
		return nil
	}

	return wire.Rejected(types.ReasonDenied)
}

func Allowed(policy libauthpol.Policy, target, action string) *types.Error {
	found, failure := Current()

	if failure != nil {
		return failure
	}

	return found.Check(policy, target, action)
}
