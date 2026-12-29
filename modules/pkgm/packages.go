package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/provide/packages"
	"topsinoty.com/os/share/contracts/types"
)

type (
	modulesOutcome  = cm.Result[types.ModuleIds, types.ModuleIds, types.Error]
	manifestOutcome = cm.Result[packages.ManifestShape, types.Manifest, types.Error]
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func allowed(action string) error {
	return caller.Allowed(policy, "os.packages#Packages", action)
}

func installPackage(artifact cm.List[uint8]) wire.Named[types.ModuleID] {
	if err := allowed("Install"); err != nil {
		return wire.Answer[wire.Named[types.ModuleID]](types.ModuleID(""), err)
	}

	return wire.Answer[wire.Named[types.ModuleID]](install(artifact))
}

func listPackages() modulesOutcome {
	if err := allowed("ListInstalled"); err != nil {
		return wire.Answer[modulesOutcome](types.ModuleIds{}, err)
	}

	return wire.Answer[modulesOutcome](listInstalled())
}

func describePackage(module types.ModuleID) manifestOutcome {
	if err := allowed("Describe"); err != nil {
		return wire.Answer[manifestOutcome](types.Manifest{}, err)
	}

	return wire.Answer[manifestOutcome](describe(module))
}

func startPackage(module types.ModuleID) wire.Named[types.InstanceID] {
	if err := allowed("Start"); err != nil {
		return wire.Answer[wire.Named[types.InstanceID]](types.InstanceID(""), err)
	}

	return wire.Answer[wire.Named[types.InstanceID]](start(module))
}

func removePackage(module types.ModuleID) wire.Unit {
	if err := allowed("Remove"); err != nil {
		return wire.Done(err)
	}

	return wire.Done(remove(module))
}
