package adapters

import (
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
)

type Authority struct {
	Policy libauthpol.Policy
}

func (authority Authority) Authorize(operation string) error {
	return caller.Allowed(authority.Policy, "os.packages#Packages", operation)
}
