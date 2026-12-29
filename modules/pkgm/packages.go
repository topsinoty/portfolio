//go:build tinygo.wasm

package main

import (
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

func stored() (records, *types.Error) {
	found, failure := wire.Take(storage.Get(installed))

	if failure != nil {
		return records{}, failure
	}

	bytes := found.Some()

	if bytes == nil {
		return records{}, nil
	}

	kept, broken := input.JSON[records](bytes.Slice(), "required")

	return kept, wire.Refusal(broken)
}

func commit(kept records) *types.Error {
	_, failure := wire.Take(storage.Put(cm.ToList(values.Encode(kept)), installed))

	return failure
}

func retained(module types.ID) (cm.List[uint8], *types.Error) {
	kept, failure := stored()

	if failure != nil {
		return cm.List[uint8]{}, failure
	}

	bytes, present := kept[string(module)]

	if !present {
		return cm.List[uint8]{}, wire.Rejected(types.ReasonMissing)
	}

	return cm.ToList(bytes), nil
}

func install(artifact cm.List[uint8]) (types.ID, *types.Error) {
	inspected, failure := wire.Take(loader.Inspect(artifact))

	if failure != nil {
		return "", failure
	}

	kept, failure := stored()

	if failure != nil {
		return "", failure
	}

	module := inspected.Module

	if _, present := kept[string(module)]; present {
		return module, nil
	}

	kept[string(module)] = artifact.Slice()

	return module, commit(kept)
}

func listInstalled() (types.Ids, *types.Error) {
	kept, failure := stored()

	return wire.Ids(slices.Sorted(maps.Keys(kept))), failure
}

func describe(module types.ID) (types.Manifest, *types.Error) {
	artifact, failure := retained(module)

	if failure != nil {
		return types.Manifest{}, failure
	}

	inspected, failure := wire.Take(loader.Inspect(artifact))

	if failure != nil {
		return types.Manifest{}, failure
	}

	if inspected.Module != module {
		return types.Manifest{}, wire.Rejected(types.ReasonInvalid)
	}

	return inspected.Manifest, nil
}

func start(module types.ID) (types.ID, *types.Error) {
	artifact, failure := retained(module)

	if failure != nil {
		return "", failure
	}

	staged, failure := wire.Take(loader.Load(artifact))

	if failure != nil {
		return "", failure
	}

	if staged != module {
		return "", wire.Rejected(types.ReasonInvalid)
	}

	return wire.Take(loader.Activate(module))
}

func remove(module types.ID) *types.Error {
	kept, failure := stored()

	if failure != nil {
		return failure
	}

	if _, present := kept[string(module)]; !present {
		return wire.Rejected(types.ReasonMissing)
	}

	delete(kept, string(module))

	_, failure = wire.Take(loader.Unload(module))

	if failure != nil && !wire.RefusedAs(failure, types.ReasonMissing) {
		return failure
	}

	return commit(kept)
}
