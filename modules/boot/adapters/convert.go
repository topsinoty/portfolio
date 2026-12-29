package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	service "topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

func fromPolicy(given types.Policy) core.Policy {
	return core.Policy{
		ID: string(given.ID),
		Approve: wire.Each(given.Approve.Slice(), func(rule types.Rule) libauthpol.Rule {
			return libauthpol.Rule{
				Role:   string(rule.Role),
				Target: string(rule.Target),
				Action: string(rule.Action),
			}
		}),
		Facilities: wire.Each(given.Facilities.Slice(), func(facility types.Facility) loader.Facility {
			return loader.Facility{Service: string(facility.Service), Role: string(facility.Role)}
		}),
	}
}

func fromReleases(given types.Releases) []loader.Release {
	return wire.Each(given.Slice(), func(release types.Release) loader.Release {
		return loader.Release{
			Contract:  wire.FromContract(release.Contract),
			Interface: string(release.Interface),
			Bundle:    release.Bundle.Slice(),
		}
	})
}

func fromPlan(given types.Plan) core.Plan {
	return core.Plan{
		Profile: string(given.Profile),
		Policy:  string(given.Policy),
		Roles:   wire.Each(given.Roles.Slice(), wire.FromContract),
		Choices: wire.Each(given.Choices.Slice(), func(chosen types.Choice) core.Choice {
			return core.Choice{Role: wire.FromContract(chosen.Role), Module: string(chosen.Module)}
		}),
		Seeds: fromArtifacts(given.Seeds),
	}
}

func fromArtifacts(given types.Artifacts) [][]byte {
	return wire.Each(given.Slice(), func(seed cm.List[uint8]) []byte { return seed.Slice() })
}

func toDerived(found core.Derived) service.DeriveOutput {
	choices := wire.Each(found.Choices, func(chosen core.Choice) types.Choice {
		return types.Choice{Role: wire.ToContract(chosen.Role), Module: types.ModuleID(chosen.Module)}
	})

	return service.DeriveOutput{
		Roles:   types.Contracts(cm.ToList(wire.Each(found.Roles, wire.ToContract))),
		Choices: types.Choices(cm.ToList(choices)),
		Policy:  toPolicy(found.Policy),
	}
}

func toPolicy(given core.Policy) types.Policy {
	approve := wire.Each(given.Approve, func(rule libauthpol.Rule) types.Rule {
		return types.Rule{
			Role:   types.ID(rule.Role),
			Target: types.ID(rule.Target),
			Action: types.ID(rule.Action),
		}
	})

	facilities := wire.Each(given.Facilities, func(facility loader.Facility) types.Facility {
		return types.Facility{Service: types.ID(facility.Service), Role: types.ID(facility.Role)}
	})

	return types.Policy{
		ID:         types.ID(given.ID),
		Approve:    types.Rules(cm.ToList(approve)),
		Facilities: types.Facilities(cm.ToList(facilities)),
	}
}
