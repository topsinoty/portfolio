package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/pkgm/core"
	"topsinoty.com/os/share/contracts/call/storage"
)

const installedKey = "packages/installed"

type Storage struct{}

func (Storage) Load() (core.Installed, error) {
	data, err := wire.Take(storage.Get(installedKey))

	if err != nil {
		return nil, err
	}

	encoded := data.Some()

	if encoded == nil {
		return core.Installed{}, nil
	}

	return input.JSON[core.Installed](encoded.Slice(), "required")
}

func (Storage) Save(installed core.Installed) error {
	return wire.Ended(storage.Put(cm.ToList(values.Encode(installed)), installedKey))
}
