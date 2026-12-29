//go:build tinygo.wasm

package main

import (
	"maps"
	"slices"
	"strings"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/fs/fs"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/provide/files"
	"topsinoty.com/os/share/contracts/types"
)

const revisions types.ID = "files/revisions/"

type (
	statOutcome = cm.Result[files.StatOutputShape, files.StatOutput, types.Error]
	listOutcome = cm.Result[types.Entries, types.Entries, types.Error]
)

func absent(nodes fs.Tree, path string) *types.Error {
	if _, present := nodes[path]; present {
		return wire.Rejected(types.ReasonInvalid)
	}

	return wire.Rejected(types.ReasonMissing)
}

func read(relative types.ID) (cm.List[uint8], *types.Error) {
	nodes, target, failure := opened(relative, "Read")

	if failure != nil {
		return cm.List[uint8]{}, failure
	}

	found, present := nodes[target]

	if !present || found.Directory {
		return cm.List[uint8]{}, absent(nodes, target)
	}

	return cm.ToList(found.Data), nil
}

func write(data cm.List[uint8], relative types.ID) *types.Error {
	nodes, target, failure := opened(relative, "Write")

	if failure != nil {
		return failure
	}

	if target == "/" || nodes.IsDirectory(target) {
		return wire.Rejected(types.ReasonConflict)
	}

	if !nodes.IsDirectory(fs.Parent(target)) {
		return absent(nodes, fs.Parent(target))
	}

	next := maps.Clone(nodes)

	next[target] = fs.Node{Data: data.Slice()}

	return commit(next)
}

func stat(relative types.ID) (files.StatOutput, *types.Error) {
	nodes, target, failure := opened(relative, "Stat")

	if failure != nil {
		return files.StatOutput{}, failure
	}

	found, present := nodes[target]

	if !present {
		return files.StatOutput{}, wire.Rejected(types.ReasonMissing)
	}

	return files.StatOutput{Directory: found.Directory, Size: files.ByteCount(len(found.Data))}, nil
}

func list(relative types.ID) (types.Entries, *types.Error) {
	nodes, target, failure := opened(relative, "List")

	if failure != nil {
		return types.Entries{}, failure
	}

	if !nodes.IsDirectory(target) {
		return types.Entries{}, absent(nodes, target)
	}

	var children []types.FileEntry

	for _, path := range slices.Sorted(maps.Keys(nodes)) {
		if path != target && fs.Parent(path) == target {
			children = append(children, types.FileEntry{
				Name:      types.ID(path[strings.LastIndex(path, "/")+1:]),
				Directory: nodes[path].Directory,
			})
		}
	}

	return types.Entries(cm.ToList(children)), nil
}

func chdir(relative types.ID) (types.ID, *types.Error) {
	asking, target, failure := located(relative, "Chdir")

	if failure != nil {
		return "", failure
	}

	nodes, failure := live()

	if failure != nil {
		return "", failure
	}

	if !nodes.IsDirectory(target) {
		return "", absent(nodes, target)
	}

	working[asking] = target

	return types.ID(target), nil
}

func checkpoint() (types.ID, *types.Error) {
	if failure := caller.Allowed(policy, "/", "Checkpoint"); failure != nil {
		return "", failure
	}

	nodes, failure := live()

	if failure != nil {
		return "", failure
	}

	bytes := fs.Encode(nodes)
	id := types.ID(values.Pin(bytes))

	_, failure = wire.Take(storage.Put(cm.ToList(bytes), revisions+id))

	return id, failure
}

func restore(id types.ID) *types.Error {
	if failure := caller.Allowed(policy, "/", "Restore"); failure != nil {
		return failure
	}

	stored, failure := wire.Take(storage.Get(revisions + id))

	if failure != nil {
		return failure
	}

	bytes := stored.Some()

	if bytes == nil {
		return wire.Rejected(types.ReasonMissing)
	}

	if values.Pin(bytes.Slice()) != string(id) {
		return wire.Rejected(types.ReasonInvalid)
	}

	nodes, broken := fs.Decode(bytes.Slice())

	if broken.Failed {
		return wire.Refusal(broken)
	}

	return commit(nodes)
}

func init() {
	files.Exports.Read = contracts.Serve1(func(path types.ID) wire.Blob {
		return wire.Answer[wire.Blob](read(path))
	})

	files.Exports.Write = contracts.Serve2(func(data cm.List[uint8], path types.ID) wire.Unit {
		return wire.Done(write(data, path))
	})

	files.Exports.Stat = contracts.Serve1(func(path types.ID) statOutcome {
		return wire.Answer[statOutcome](stat(path))
	})

	files.Exports.List = contracts.Serve1(func(path types.ID) listOutcome {
		return wire.Answer[listOutcome](list(path))
	})

	files.Exports.Chdir = contracts.Serve1(func(path types.ID) wire.Named {
		return wire.Answer[wire.Named](chdir(path))
	})

	files.Exports.Checkpoint = contracts.Serve0(func() wire.Named {
		return wire.Answer[wire.Named](checkpoint())
	})

	files.Exports.Restore = contracts.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(restore(id))
	})
}
