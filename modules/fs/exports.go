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

func absent(nodes fs.Tree, path string) error {
	if _, present := nodes[path]; present {
		return values.Invalid
	}

	return values.Missing
}

func read(relative types.ID) (cm.List[uint8], error) {
	nodes, target, err := opened(relative, "Read")

	if err != nil {
		return cm.List[uint8]{}, err
	}

	found, present := nodes[target]

	if !present || found.Directory {
		return cm.List[uint8]{}, absent(nodes, target)
	}

	return cm.ToList(found.Data), nil
}

func write(data cm.List[uint8], relative types.ID) error {
	nodes, target, err := opened(relative, "Write")

	if err != nil {
		return err
	}

	if nodes.IsDirectory(target) {
		return values.Conflict
	}

	if !nodes.IsDirectory(fs.Parent(target)) {
		return absent(nodes, fs.Parent(target))
	}

	next := maps.Clone(nodes)

	next[target] = fs.Node{Data: data.Slice()}

	return commit(next)
}

func stat(relative types.ID) (files.StatOutput, error) {
	nodes, target, err := opened(relative, "Stat")

	if err != nil {
		return files.StatOutput{}, err
	}

	found, present := nodes[target]

	if !present {
		return files.StatOutput{}, values.Missing
	}

	return files.StatOutput{Directory: found.Directory, Size: files.ByteCount(len(found.Data))}, nil
}

func list(relative types.ID) (types.Entries, error) {
	nodes, target, err := opened(relative, "List")

	if err != nil {
		return types.Entries{}, err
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

func chdir(relative types.ID) (types.ID, error) {
	asking, target, err := located(relative, "Chdir")

	if err != nil {
		return "", err
	}

	nodes, err := live()

	if err != nil {
		return "", err
	}

	if !nodes.IsDirectory(target) {
		return "", absent(nodes, target)
	}

	working[asking] = target

	return types.ID(target), nil
}

func checkpoint() (types.ID, error) {
	if err := caller.Allowed(policy, "/", "Checkpoint"); err != nil {
		return "", err
	}

	nodes, err := live()

	if err != nil {
		return "", err
	}

	bytes := fs.Encode(nodes)
	id := types.ID(values.Pin(bytes))

	_, err = wire.Take(storage.Put(cm.ToList(bytes), revisions+id))

	return id, err
}

func restore(id types.ID) error {
	if err := caller.Allowed(policy, "/", "Restore"); err != nil {
		return err
	}

	stored, err := wire.Take(storage.Get(revisions + id))

	if err != nil {
		return err
	}

	bytes := stored.Some()

	if bytes == nil {
		return values.Missing
	}

	if values.Pin(bytes.Slice()) != string(id) {
		return values.Invalid
	}

	nodes, err := fs.Decode(bytes.Slice())

	if err != nil {
		return err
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

	files.Exports.Chdir = contracts.Serve1(func(path types.ID) wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](chdir(path))
	})

	files.Exports.Checkpoint = contracts.Serve0(func() wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](checkpoint())
	})

	files.Exports.Restore = contracts.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(restore(id))
	})
}
