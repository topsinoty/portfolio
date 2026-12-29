//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	service "topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

func seedsFrom(given types.Artifacts) [][]byte {
	return wire.Each(given.Slice(), func(seed cm.List[uint8]) []byte { return seed.Slice() })
}

func releasesFrom(given types.Releases) []loader.Release {
	return wire.Each(given.Slice(), func(release types.Release) loader.Release {
		return loader.Release{
			Contract:  wire.FromContract(release.Contract),
			Interface: string(release.Interface),
			Bundle:    release.Bundle.Slice(),
		}
	})
}

func planFrom(given types.Plan) boot.Plan {
	return boot.Plan{
		Profile: string(given.Profile),
		Policy:  string(given.Policy),
		Roles:   wire.Each(given.Roles.Slice(), wire.FromContract),
		Choices: wire.Each(given.Choices.Slice(), func(chosen types.Choice) boot.Choice {
			return boot.Choice{Role: wire.FromContract(chosen.Role), Module: string(chosen.Module)}
		}),
		Seeds: seedsFrom(given.Seeds),
	}
}

func policyFrom(given types.Policy) boot.Policy {
	return boot.Policy{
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

func policyTo(given boot.Policy) types.Policy {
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

func derivedTo(found boot.Derived) service.DeriveOutput {
	choices := wire.Each(found.Choices, func(chosen boot.Choice) types.Choice {
		return types.Choice{Role: wire.ToContract(chosen.Role), Module: types.ModuleID(chosen.Module)}
	})

	return service.DeriveOutput{
		Roles:   types.Contracts(cm.ToList(wire.Each(found.Roles, wire.ToContract))),
		Choices: types.Choices(cm.ToList(choices)),
		Policy:  policyTo(found.Policy),
	}
}
