//go:build tinygo.wasm

package caller

import (
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/os/share/contracts/call/process"
)

type Caller struct {
	Process string
	roles   []string
}

func Current() (Caller, error) {
	origin, err := wire.Take(process.Origin())

	return Caller{Process: string(origin.Process), roles: wire.Names(origin.Roles)}, err
}

func (caller Caller) Check(policy libauthpol.Policy, target, action string) error {
	if policy.Allows(caller.roles, target, action) {
		return nil
	}

	return values.Denied
}

func Allowed(policy libauthpol.Policy, target, action string) error {
	found, err := Current()

	if err != nil {
		return err
	}

	return found.Check(policy, target, action)
}
