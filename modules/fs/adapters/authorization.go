package adapters

import (
	"topsinoty.com/modules/fs/core"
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
		Authorize: func(path, operation string) error {
			return asking.Check(authority.Policy, path, operation)
		},
	}, err
}
