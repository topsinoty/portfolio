package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/libauthpol"
	service "topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

func fromPolicy(given service.Policy) core.Policy {
	return core.Policy{
		ID: string(given.ID),
		Approve: wire.Each(given.Approve.Slice(), func(rule service.Rule) libauthpol.Rule {
			return libauthpol.Rule{
				Role:   string(rule.Role),
				Target: string(rule.Target),
				Action: string(rule.Action),
			}
		}),
		Facilities: wire.Each(given.Facilities.Slice(), func(facility service.Facility) loader.Facility {
			return loader.Facility{Service: string(facility.Service), Role: string(facility.Role)}
		}),
	}
}

func fromReleases(given service.Releases) []loader.Release {
	return wire.Each(given.Slice(), func(release service.Release) loader.Release {
		return loader.Release{
			Contract:  wire.FromContract(release.Contract),
			Interface: string(release.Interface),
			Bundle:    release.Bundle.Slice(),
		}
	})
}

func fromPlan(given service.Plan) core.Plan {
	return core.Plan{
		Profile: string(given.Profile),
		Policy:  string(given.Policy),
		Roles:   wire.Each(given.Roles.Slice(), wire.FromContract),
		Choices: wire.Each(given.Choices.Slice(), func(chosen service.Choice) core.Choice {
			return core.Choice{Role: wire.FromContract(chosen.Role), Module: string(chosen.Module)}
		}),
		Seeds: fromArtifacts(given.Seeds),
	}
}

func fromArtifacts(given service.Artifacts) [][]byte {
	return wire.Each(given.Slice(), func(seed cm.List[uint8]) []byte { return seed.Slice() })
}

func toDerived(found core.Derived) service.DeriveOutput {
	choices := wire.Each(found.Choices, func(chosen core.Choice) service.Choice {
		return service.Choice{Role: wire.ToContract(chosen.Role), Module: types.ModuleID(chosen.Module)}
	})

	return service.DeriveOutput{
		Roles:   types.Contracts(cm.ToList(wire.Each(found.Roles, wire.ToContract))),
		Choices: service.Choices(cm.ToList(choices)),
		Policy:  toPolicy(found.Policy),
	}
}

func toPolicy(given core.Policy) service.Policy {
	approve := wire.Each(given.Approve, func(rule libauthpol.Rule) service.Rule {
		return service.Rule{
			Role:   types.ID(rule.Role),
			Target: types.ID(rule.Target),
			Action: types.ID(rule.Action),
		}
	})

	facilities := wire.Each(given.Facilities, func(facility loader.Facility) service.Facility {
		return service.Facility{Service: types.ID(facility.Service), Role: types.ID(facility.Role)}
	})

	return service.Policy{
		ID:         types.ID(given.ID),
		Approve:    service.Rules(cm.ToList(approve)),
		Facilities: service.Facilities(cm.ToList(facilities)),
	}
}

func fromLimits(given types.Limits) loader.Limits {
	return loader.Limits{
		MemoryBytes:      uint64(given.MemoryBytes),
		Threads:          wire.Counted(given.Threads),
		OutstandingCalls: wire.Counted(given.OutstandingCalls),
	}
}

func toLimits(given loader.Limits) types.Limits {
	return types.Limits{
		MemoryBytes:      types.Amount(given.MemoryBytes),
		Threads:          types.Amount(given.Threads),
		OutstandingCalls: types.Amount(given.OutstandingCalls),
	}
}

func toNeeds(given []loader.Need) types.Needs {
	return types.Needs(cm.ToList(wire.Each(given, func(need loader.Need) types.Need {
		return types.Need{Target: types.ID(need.Target), Action: types.ID(need.Action)}
	})))
}
