package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/pkgm/core"
	provided "topsinoty.com/os/share/contracts/provide/packages"
	"topsinoty.com/os/share/contracts/types"
)

type (
	modulesResult  = cm.Result[provided.ModuleIds, provided.ModuleIds, types.Error]
	manifestResult = cm.Result[provided.ManifestShape, types.Manifest, types.Error]
)

func ExportPackages(packages *core.Packages[types.Manifest]) {
	provided.Exports.Install = wire.Serve1(func(artifact cm.List[uint8]) wire.Named[types.ModuleID] {
		return wire.Identified[types.ModuleID](packages.Install(artifact.Slice()))
	})

	provided.Exports.ListInstalled = wire.Serve0(func() modulesResult {
		modules, err := packages.ListInstalled()

		return wire.Answer[modulesResult](provided.ModuleIds(cm.ToList(wire.Each(modules, moduleID))), err)
	})

	provided.Exports.Describe = wire.Serve1(func(module types.ModuleID) manifestResult {
		return wire.Answer[manifestResult](packages.Describe(string(module)))
	})

	provided.Exports.Start = wire.Serve1(func(module types.ModuleID) wire.Named[types.InstanceID] {
		return wire.Identified[types.InstanceID](packages.Start(string(module)))
	})

	provided.Exports.Remove = wire.Serve1(func(module types.ModuleID) wire.Unit {
		return wire.Done(packages.Remove(string(module)))
	})
}

func moduleID(module string) types.ModuleID {
	return types.ModuleID(module)
}
