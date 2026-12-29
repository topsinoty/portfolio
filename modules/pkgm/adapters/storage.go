package adapters

import (
	"strings"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/types"
)

const packagePrefix = "package/"

type Storage struct{}

func (Storage) Installed() ([]string, error) {
	keys, err := wire.Take(storage.List(packagePrefix))

	return wire.Each(keys.Slice(), moduleOf), err
}

func (Storage) Artifact(module string) ([]byte, error) {
	data, err := wire.Take(storage.Get(keyOf(module)))

	if err != nil {
		return nil, err
	}

	artifact := data.Some()

	if artifact == nil {
		return nil, values.Missing
	}

	return artifact.Slice(), nil
}

func (Storage) Retain(module string, artifact []byte) error {
	return wire.Ended(storage.Put(cm.ToList(artifact), keyOf(module)))
}

func (Storage) Release(module string) error {
	return wire.Ended(storage.Delete(keyOf(module)))
}

func keyOf(module string) types.ID {
	return types.ID(packagePrefix + module)
}

func moduleOf(key types.ID) string {
	return strings.TrimPrefix(string(key), packagePrefix)
}
