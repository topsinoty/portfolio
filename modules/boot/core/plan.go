package core

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Plan struct {
	Profile string
	Policy  string
	Roles   []values.Contract
	Choices []Choice
	Seeds   [][]byte
}

type Choice struct {
	Role   values.Contract
	Module string
}

func (plan Plan) validate(declared profile, policy Policy, probed values.Probed) error {
	for _, facility := range policy.Facilities {
		if !slices.Contains(probed.Facilities, facility.Service) {
			return values.Unsupported
		}
	}

	offered := slices.Contains(probed.Profiles, plan.Profile)

	if plan.Profile != declared.ID || !offered || !declared.metBy(probed.Bounds) {
		return values.Unsupported
	}

	if plan.Policy != policy.ID {
		return values.Invalid
	}

	chosen := map[values.Contract]bool{}

	for _, choice := range plan.Choices {
		if chosen[choice.Role] {
			return values.Conflict
		}

		chosen[choice.Role] = true
	}

	return nil
}

func (plan Plan) role(service string) values.Contract {
	for _, role := range plan.Roles {
		if role.Service == service {
			return role
		}
	}

	return values.Contract{}
}
