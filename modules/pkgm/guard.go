//go:build tinygo.wasm

package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/provide/packages"
	"topsinoty.com/os/share/contracts/types"
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func allowed(action string) *types.Error {
	return caller.Allowed(policy, "os.packages#Packages", action)
}

func init() {
	packages.Exports.Install = contracts.Serve1(func(artifact cm.List[uint8]) idOutcome {
		if failure := allowed("Install"); failure != nil {
			return cm.Err[idOutcome](*failure)
		}

		return install(artifact)
	})

	packages.Exports.ListInstalled = contracts.Serve0(func() idsOutcome {
		if failure := allowed("ListInstalled"); failure != nil {
			return cm.Err[idsOutcome](*failure)
		}

		return listInstalled()
	})

	packages.Exports.Describe = contracts.Serve1(func(module packages.ID) manifestOutcome {
		if failure := allowed("Describe"); failure != nil {
			return cm.Err[manifestOutcome](*failure)
		}

		return describe(module)
	})

	packages.Exports.Start = contracts.Serve1(func(module packages.ID) idOutcome {
		if failure := allowed("Start"); failure != nil {
			return cm.Err[idOutcome](*failure)
		}

		return start(module)
	})

	packages.Exports.Remove = contracts.Serve1(func(module packages.ID) doneOutcome {
		if failure := allowed("Remove"); failure != nil {
			return cm.Err[doneOutcome](*failure)
		}

		return remove(module)
	})
}
