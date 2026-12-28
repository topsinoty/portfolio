//go:build tinygo.wasm

package main

import (
	"encoding/json"
	"maps"
	"slices"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/packages/build/gen/os/loader/loader"
	"topsinoty.com/modules/packages/build/gen/os/packages/packages"
	"topsinoty.com/modules/packages/build/gen/os/storage/storage"
	"topsinoty.com/modules/packages/build/gen/os/types/types"
)

const installed = "packages/installed"

type (
	idOutcome       = cm.Result[string, packages.ID, packages.Error]
	idsOutcome      = cm.Result[types.Ids, types.Ids, packages.Error]
	manifestOutcome = cm.Result[packages.ManifestShape, packages.Manifest, packages.Error]
	doneOutcome     = cm.Result[packages.Error, struct{}, packages.Error]
	records         = map[string][]byte
)

func rejected(reason types.Reason) *types.Error {
	found := types.ErrorRejected(types.Rejected{Reason: reason})
	return &found
}

func stored() (records, *types.Error) {
	found := storage.Get(installed)
	if failure := found.Err(); failure != nil {
		return records{}, failure
	}
	kept := records{}
	bytes := found.OK().Some()
	if bytes == nil {
		return kept, nil
	}
	if json.Unmarshal(bytes.Slice(), &kept) != nil || kept == nil {
		return records{}, rejected(types.ReasonInvalid)
	}
	return kept, nil
}

func commit(kept records) *types.Error {
	bytes, _ := json.Marshal(kept)
	put := storage.Put(cm.ToList(bytes), installed)
	return put.Err()
}

func retained(module packages.ID) ([]byte, *types.Error) {
	kept, failure := stored()
	if failure != nil {
		return []byte{}, failure
	}
	bytes, present := kept[string(module)]
	if !present {
		return []byte{}, rejected(types.ReasonMissing)
	}
	return bytes, nil
}

func install(artifact cm.List[uint8]) idOutcome {
	inspected := loader.Inspect(artifact)
	if failure := inspected.Err(); failure != nil {
		return cm.Err[idOutcome](*failure)
	}
	module := inspected.OK().Module
	kept, failure := stored()
	if failure != nil {
		return cm.Err[idOutcome](*failure)
	}
	if _, present := kept[string(module)]; !present {
		kept[string(module)] = artifact.Slice()
		if failure := commit(kept); failure != nil {
			return cm.Err[idOutcome](*failure)
		}
	}
	return cm.OK[idOutcome](module)
}

func listInstalled() idsOutcome {
	kept, failure := stored()
	if failure != nil {
		return cm.Err[idsOutcome](*failure)
	}
	var modules []types.ID
	for _, module := range slices.Sorted(maps.Keys(kept)) {
		modules = append(modules, types.ID(module))
	}
	return cm.OK[idsOutcome](types.Ids(cm.ToList(modules)))
}

func describe(module packages.ID) manifestOutcome {
	bytes, failure := retained(module)
	if failure != nil {
		return cm.Err[manifestOutcome](*failure)
	}
	inspected := loader.Inspect(cm.ToList(bytes))
	if failure := inspected.Err(); failure != nil {
		return cm.Err[manifestOutcome](*failure)
	}
	if inspected.OK().Module != module {
		return cm.Err[manifestOutcome](*rejected(types.ReasonInvalid))
	}
	return cm.OK[manifestOutcome](inspected.OK().Manifest)
}

func start(module packages.ID) idOutcome {
	bytes, failure := retained(module)
	if failure != nil {
		return cm.Err[idOutcome](*failure)
	}
	staged := loader.Load(cm.ToList(bytes))
	if failure := staged.Err(); failure != nil {
		return cm.Err[idOutcome](*failure)
	}
	if *staged.OK() != module {
		return cm.Err[idOutcome](*rejected(types.ReasonInvalid))
	}
	return loader.Activate(module)
}

func remove(module packages.ID) doneOutcome {
	kept, failure := stored()
	if failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	if _, present := kept[string(module)]; !present {
		return cm.Err[doneOutcome](*rejected(types.ReasonMissing))
	}
	delete(kept, string(module))
	unloaded := loader.Unload(module)
	if failure := unloaded.Err(); failure != nil {
		refusal := failure.Rejected()
		if refusal == nil || refusal.Reason != types.ReasonMissing {
			return cm.Err[doneOutcome](*failure)
		}
	}
	if failure := commit(kept); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	return cm.OK[doneOutcome](struct{}{})
}

func init() {
	packages.Exports.Install = contracts.Serve1(install)
	packages.Exports.ListInstalled = contracts.Serve0(listInstalled)
	packages.Exports.Describe = contracts.Serve1(describe)
	packages.Exports.Start = contracts.Serve1(start)
	packages.Exports.Remove = contracts.Serve1(remove)
}
