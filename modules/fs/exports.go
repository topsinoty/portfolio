//go:build tinygo.wasm

package main

import (
	"maps"
	"slices"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/fs/fs"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/provide/files"
	"topsinoty.com/os/share/contracts/types"
)

type (
	readOutcome  = cm.Result[cm.List[uint8], cm.List[uint8], files.Error]
	writeOutcome = cm.Result[files.Error, struct{}, files.Error]
	statOutcome  = cm.Result[files.StatOutputShape, files.StatOutput, files.Error]
	listOutcome  = cm.Result[files.Entries, files.Entries, files.Error]
	pathOutcome  = cm.Result[string, files.ID, files.Error]
)

func opened(relative files.ID, action string) (fs.Tree, string, *types.Error) {
	_, target, failure := located(relative, action)

	if failure != nil {
		return fs.Tree{}, "", failure
	}

	nodes, failure := live()

	return nodes, target, failure
}

func absent(nodes fs.Tree, path string) *types.Error {
	if _, present := nodes[path]; present {
		return wire.Rejected(types.ReasonInvalid)
	}

	return wire.Rejected(types.ReasonMissing)
}

func read(relative files.ID) readOutcome {
	nodes, target, failure := opened(relative, "Read")

	if failure != nil {
		return cm.Err[readOutcome](*failure)
	}

	if found, present := nodes[target]; present && !found.Directory {
		return cm.OK[readOutcome](cm.ToList(found.Data))
	}

	return cm.Err[readOutcome](*absent(nodes, target))
}

func write(data cm.List[uint8], relative files.ID) writeOutcome {
	nodes, target, failure := opened(relative, "Write")

	if failure != nil {
		return cm.Err[writeOutcome](*failure)
	}

	if target == "/" || nodes.IsDirectory(target) {
		return cm.Err[writeOutcome](*wire.Rejected(types.ReasonConflict))
	}

	if !nodes.IsDirectory(fs.Parent(target)) {
		return cm.Err[writeOutcome](*absent(nodes, fs.Parent(target)))
	}

	next := maps.Clone(nodes)

	next[target] = fs.Node{Data: data.Slice()}

	if failure := commit(next); failure != nil {
		return cm.Err[writeOutcome](*failure)
	}

	return cm.OK[writeOutcome](struct{}{})
}

func stat(relative files.ID) statOutcome {
	nodes, target, failure := opened(relative, "Stat")

	if failure != nil {
		return cm.Err[statOutcome](*failure)
	}

	found, present := nodes[target]

	if !present {
		return cm.Err[statOutcome](*wire.Rejected(types.ReasonMissing))
	}

	return cm.OK[statOutcome](
		files.StatOutput{Directory: found.Directory, Size: files.ByteCount(len(found.Data))},
	)
}

func list(relative files.ID) listOutcome {
	nodes, target, failure := opened(relative, "List")

	if failure != nil {
		return cm.Err[listOutcome](*failure)
	}

	if !nodes.IsDirectory(target) {
		return cm.Err[listOutcome](*absent(nodes, target))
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

	return cm.OK[listOutcome](files.Entries(cm.ToList(children)))
}

func chdir(relative files.ID) pathOutcome {
	asking, target, failure := located(relative, "Chdir")

	if failure != nil {
		return cm.Err[pathOutcome](*failure)
	}

	nodes, failure := live()

	if failure != nil {
		return cm.Err[pathOutcome](*failure)
	}

	if !nodes.IsDirectory(target) {
		return cm.Err[pathOutcome](*absent(nodes, target))
	}

	working[asking] = target

	return cm.OK[pathOutcome](files.ID(target))
}

func checkpoint() pathOutcome {
	if failure := caller.Allowed(policy, "/", "Checkpoint"); failure != nil {
		return cm.Err[pathOutcome](*failure)
	}

	nodes, failure := live()

	if failure != nil {
		return cm.Err[pathOutcome](*failure)
	}

	bytes := fs.Encode(nodes)
	id := fs.Revision(bytes)

	put := storage.Put(cm.ToList(bytes), types.ID("files/revisions/"+id))

	if failure := put.Err(); failure != nil {
		return cm.Err[pathOutcome](*failure)
	}

	return cm.OK[pathOutcome](files.ID(id))
}

func restore(id files.ID) writeOutcome {
	if failure := caller.Allowed(policy, "/", "Restore"); failure != nil {
		return cm.Err[writeOutcome](*failure)
	}

	stored := storage.Get(types.ID("files/revisions/" + string(id)))

	if failure := stored.Err(); failure != nil {
		return cm.Err[writeOutcome](*failure)
	}

	bytes := stored.OK().Some()

	if bytes == nil {
		return cm.Err[writeOutcome](*wire.Rejected(types.ReasonMissing))
	}

	if fs.Revision(bytes.Slice()) != string(id) {
		return cm.Err[writeOutcome](*wire.Rejected(types.ReasonInvalid))
	}

	nodes, err := fs.Decode(bytes.Slice())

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
