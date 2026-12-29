//go:build tinygo.wasm

package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/provide/packages"
	"topsinoty.com/os/share/contracts/types"
)

type (
	idsOutcome      = cm.Result[types.Ids, types.Ids, types.Error]
	manifestOutcome = cm.Result[packages.ManifestShape, types.Manifest, types.Error]
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func guarded[T any](action string, act func() (T, *types.Error)) (T, *types.Error) {
	if failure := caller.Allowed(policy, "os.packages#Packages", action); failure != nil {
		var none T

		return none, failure
	}

	return act()
}

func init() {
	packages.Exports.Install = contracts.Serve1(func(artifact cm.List[uint8]) wire.Named {
		return wire.Answer[wire.Named](guarded("Install", func() (types.ID, *types.Error) {
			return install(artifact)
		}))
	})

	packages.Exports.ListInstalled = contracts.Serve0(func() idsOutcome {
		return wire.Answer[idsOutcome](guarded("ListInstalled", listInstalled))
	})

	packages.Exports.Describe = contracts.Serve1(func(module types.ID) manifestOutcome {
		return wire.Answer[manifestOutcome](guarded("Describe", func() (types.Manifest, *types.Error) {
			return describe(module)
		}))
	})

	packages.Exports.Start = contracts.Serve1(func(module types.ID) wire.Named {
		return wire.Answer[wire.Named](guarded("Start", func() (types.ID, *types.Error) {
			return start(module)
		}))
	})

	packages.Exports.Remove = contracts.Serve1(func(module types.ID) wire.Unit {
		if failure := caller.Allowed(policy, "os.packages#Packages", "Remove"); failure != nil {
			return wire.Done(failure)
		}

		return wire.Done(remove(module))
	})
}
