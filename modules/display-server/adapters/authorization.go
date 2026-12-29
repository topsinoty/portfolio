package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/input"
	"topsinoty.com/lib/go/values"
	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/os/share/contracts/call/policy"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

type Authority struct {
	rules types.Rules
}

func NewAuthority(source []byte) Authority {
	declared, _ := input.TOML[struct{ Allow []types.Rule }](source, values.Invalid)

	return Authority{rules: types.Rules(cm.ToList(declared.Allow))}
}

func (authority Authority) Caller() (core.Caller, error) {
	origin, err := wire.Take(process.Origin())

	return core.Caller{
		Process: string(origin.Process),
		Authorize: func(service, operation string) error {
			return wire.Ended(policy.Check(types.ID(operation), origin.Roles, authority.rules, types.ID(service)))
		},
	}, err
}
