//go:build tinygo.wasm

package main

import (
	"maps"
	"slices"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/files/build/gen/os/files/files"
	"topsinoty.com/modules/files/build/gen/os/storage/storage"
	"topsinoty.com/modules/files/build/gen/os/types/types"
)

type (
	readOutcome  = cm.Result[cm.List[uint8], cm.List[uint8], files.Error]
	writeOutcome = cm.Result[files.Error, struct{}, files.Error]
	statOutcome  = cm.Result[files.StatOutputShape, files.StatOutput, files.Error]
	listOutcome  = cm.Result[files.Entries, files.Entries, files.Error]
	pathOutcome  = cm.Result[string, files.ID, files.Error]
)

func opened(relative files.ID) (tree, string, *types.Error) {
	nodes, failure := live()
	if failure != nil {
		return tree{}, "", failure
	}
	_, target, failure := located(relative)
	return nodes, target, failure
}

func absent(nodes tree, path string) *types.Error {
	if _, present := nodes[path]; present {
		return rejected(types.ReasonInvalid)
	}
	return rejected(types.ReasonMissing)
}

func read(relative files.ID) readOutcome {
	nodes, target, failure := opened(relative)
	if failure != nil {
		return cm.Err[readOutcome](*failure)
	}
	if found, present := nodes[target]; present && !found.directory {
		return cm.OK[readOutcome](cm.ToList(found.data))
	}
	return cm.Err[readOutcome](*absent(nodes, target))
}

func write(data cm.List[uint8], relative files.ID) writeOutcome {
	nodes, target, failure := opened(relative)
	if failure != nil {
		return cm.Err[writeOutcome](*failure)
	}
	if target == "/" || nodes.isDirectory(target) {
		return cm.Err[writeOutcome](*rejected(types.ReasonConflict))
	}
	if !nodes.isDirectory(parent(target)) {
		return cm.Err[writeOutcome](*absent(nodes, parent(target)))
	}
	next := maps.Clone(nodes)
	next[target] = node{data: data.Slice()}
	if failure := commit(next); failure != nil {
		return cm.Err[writeOutcome](*failure)
	}
	return cm.OK[writeOutcome](struct{}{})
}

func stat(relative files.ID) statOutcome {
	nodes, target, failure := opened(relative)
	if failure != nil {
		return cm.Err[statOutcome](*failure)
	}
	found, present := nodes[target]
	if !present {
		return cm.Err[statOutcome](*rejected(types.ReasonMissing))
	}
	return cm.OK[statOutcome](files.StatOutput{Directory: found.directory, Size: files.ByteCount(len(found.data))})
}

func list(relative files.ID) listOutcome {
	nodes, target, failure := opened(relative)
	if failure != nil {
		return cm.Err[listOutcome](*failure)
	}
	if !nodes.isDirectory(target) {
		return cm.Err[listOutcome](*absent(nodes, target))
	}
	var children []types.FileEntry
	for _, path := range slices.Sorted(maps.Keys(nodes)) {
		if path != target && parent(path) == target {
			children = append(children, types.FileEntry{Name: types.ID(path[strings.LastIndex(path, "/")+1:]), Directory: nodes[path].directory})
		}
	}
	return cm.OK[listOutcome](files.Entries(cm.ToList(children)))
}

func chdir(relative files.ID) pathOutcome {
	caller, target, failure := located(relative)
	if failure != nil {
		return cm.Err[pathOutcome](*failure)
	}
	nodes, failure := live()
	if failure != nil {
		return cm.Err[pathOutcome](*failure)
	}
	if !nodes.isDirectory(target) {
		return cm.Err[pathOutcome](*absent(nodes, target))
	}
	working[caller] = target
	return cm.OK[pathOutcome](files.ID(target))
}

func checkpoint() pathOutcome {
	nodes, failure := live()
	if failure != nil {
		return cm.Err[pathOutcome](*failure)
	}
	bytes := encode(nodes)
	id := revision(bytes)
	put := storage.Put(cm.ToList(bytes), types.ID("files/revisions/"+id))
	if failure := put.Err(); failure != nil {
		return cm.Err[pathOutcome](*failure)
	}
	return cm.OK[pathOutcome](files.ID(id))
}

func restore(id files.ID) writeOutcome {
	stored := storage.Get(types.ID("files/revisions/" + string(id)))
	if failure := stored.Err(); failure != nil {
		return cm.Err[writeOutcome](*failure)
	}
	bytes := stored.OK().Some()
	if bytes == nil {
		return cm.Err[writeOutcome](*rejected(types.ReasonMissing))
	}
	if revision(bytes.Slice()) != string(id) {
		return cm.Err[writeOutcome](*rejected(types.ReasonInvalid))
	}
	nodes, err := decode(bytes.Slice())
	if err != nil {
		return cm.Err[writeOutcome](*refused(err))
	}
	if failure := commit(nodes); failure != nil {
		return cm.Err[writeOutcome](*failure)
	}
	return cm.OK[writeOutcome](struct{}{})
}

func init() {
	files.Exports.Read = contracts.Serve1(read)
	files.Exports.Write = contracts.Serve2(write)
	files.Exports.Stat = contracts.Serve1(stat)
	files.Exports.List = contracts.Serve1(list)
	files.Exports.Chdir = contracts.Serve1(chdir)
	files.Exports.Checkpoint = contracts.Serve0(checkpoint)
	files.Exports.Restore = contracts.Serve1(restore)
}
