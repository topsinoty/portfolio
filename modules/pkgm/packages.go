//go:build tinygo.wasm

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

const installed = "packages/installed"

type records = map[string][]byte

func stored() (records, error) {
	found, err := wire.Take(storage.Get(installed))

	if err != nil {
		return records{}, err
	}

	bytes := found.Some()

	if bytes == nil {
		return records{}, nil
	}

	kept, err := input.JSON[records](bytes.Slice(), "required")

	return kept, err
}

func commit(kept records) error {
	_, err := wire.Take(storage.Put(cm.ToList(values.Encode(kept)), installed))

	return err
}

func retained(module types.ModuleID) (cm.List[uint8], error) {
	kept, err := stored()

	if err != nil {
		return cm.List[uint8]{}, err
	}

	bytes, present := kept[string(module)]

	if !present {
		return cm.List[uint8]{}, values.Missing
	}

	return cm.ToList(bytes), nil
}

func install(artifact cm.List[uint8]) (types.ModuleID, error) {
	inspected, err := wire.Take(loader.Inspect(artifact))

	if err != nil {
		return "", err
	}

	kept, err := stored()

	if err != nil {
		return "", err
	}

	module := inspected.Module

	if _, present := kept[string(module)]; present {
		return module, nil
	}

	kept[string(module)] = artifact.Slice()

	return module, commit(kept)
}

func listInstalled() (types.ModuleIds, error) {
	kept, err := stored()

	modules := wire.Each(slices.Sorted(maps.Keys(kept)), func(module string) types.ModuleID {
		return types.ModuleID(module)
	})

	return types.ModuleIds(cm.ToList(modules)), err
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

	if _, present := kept[string(module)]; !present {
		return values.Missing
	}

	delete(kept, string(module))

	_, err = wire.Take(loader.Unload(module))

	if err != nil && !errors.Is(err, values.Missing) {
		return err
	}

	return commit(kept)
}
