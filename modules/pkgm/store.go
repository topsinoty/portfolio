package main

import (
	"errors"
	"maps"
	"slices"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/types"
)

const installedKey = "packages/installed"

type records map[types.ModuleID][]byte

func install(artifact cm.List[uint8]) (types.ModuleID, error) {
	inspected, err := wire.Take(loader.Inspect(artifact))

	if err != nil {
		return "", err
	}

	kept, err := stored()

	if err != nil {
		return "", err
	}

	if _, present := kept[inspected.Module]; present {
		return inspected.Module, nil
	}

	kept[inspected.Module] = artifact.Slice()

	return inspected.Module, commit(kept)
}

func stored() (records, error) {
	found, err := wire.Take(storage.Get(installedKey))

	if err != nil {
		return nil, err
	}

	bytes := found.Some()

	if bytes == nil {
		return records{}, nil
	}

	return input.JSON[records](bytes.Slice(), "required")
}

func commit(kept records) error {
	return wire.Ended(storage.Put(cm.ToList(values.Encode(kept)), installedKey))
}

func listInstalled() (types.ModuleIds, error) {
	kept, err := stored()

	return types.ModuleIds(cm.ToList(slices.Sorted(maps.Keys(kept)))), err
}

func describe(module types.ModuleID) (types.Manifest, error) {
	artifact, err := retained(module)

	if err != nil {
		return types.Manifest{}, err
	}

	inspected, err := wire.Take(loader.Inspect(artifact))

	if err != nil {
		return types.Manifest{}, err
	}

	if inspected.Module != module {
		return types.Manifest{}, values.Invalid
	}

	return inspected.Manifest, nil
}

func retained(module types.ModuleID) (cm.List[uint8], error) {
	kept, err := stored()

	if err != nil {
		return cm.List[uint8]{}, err
	}

	artifact, present := kept[module]

	if !present {
		return cm.List[uint8]{}, values.Missing
	}

	return cm.ToList(artifact), nil
}

func start(module types.ModuleID) (types.InstanceID, error) {
	artifact, err := retained(module)

	if err != nil {
		return "", err
	}

	staged, err := wire.Take(loader.Load(artifact))

	if err != nil {
		return "", err
	}

	if staged != module {
		return "", values.Invalid
	}

	return wire.Take(loader.Activate(module))
}

func remove(module types.ModuleID) error {
	kept, err := stored()

	if err != nil {
		return err
	}

	if _, present := kept[module]; !present {
		return values.Missing
	}

	err = wire.Ended(loader.Unload(module))

	if err != nil && !errors.Is(err, values.Missing) {
		return err
	}

	delete(kept, module)

	return commit(kept)
}
