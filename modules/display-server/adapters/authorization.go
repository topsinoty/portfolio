package adapters

import (
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
)

type Authority struct {
	Policy libauthpol.Policy
}

func (authority Authority) Caller() (core.Caller, error) {
	asking, err := caller.Current()

	return core.Caller{
		Process: asking.Process,
		Authorize: func(service, operation string) error {
			return asking.Check(authority.Policy, service, operation)
		},
	}, err
}
