package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/pkgm/core"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

type Loader struct{}

func (Loader) Inspect(artifact []byte) (core.Verified[types.Manifest], error) {
	inspected, err := wire.Take(loader.Inspect(cm.ToList(artifact)))

	return core.Verified[types.Manifest]{
		Module:   string(inspected.Module),
		Manifest: inspected.Manifest,
	}, err
}

func (Loader) Stage(artifact []byte) (string, error) {
	return wire.ID(loader.Load(cm.ToList(artifact)))
}

func (Loader) Unstage(module string) error {
	return wire.Ended(loader.Unload(types.ModuleID(module)))
}

func (Loader) Activate(module string) (string, error) {
	return wire.ID(loader.Activate(types.ModuleID(module)))
}
