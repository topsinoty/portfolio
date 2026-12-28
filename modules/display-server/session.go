//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/call/files"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/provide/session"
	"topsinoty.com/os/share/contracts/types"
)

const committed = storage.ID("session/committed")

type (
	saved    = cm.Result[string, types.ID, types.Error]
	restored = cm.Result[session.OptionSnapshotShape, cm.Option[types.Snapshot], types.Error]
)

var (
	invalid = types.ErrorRejected(types.Rejected{Reason: types.ReasonInvalid})
	stale   = types.ErrorRejected(types.Rejected{Reason: types.ReasonConflict})
)

func current(revision string) *types.Error {
	if revision == "" {
		return nil
	}
	stored := storage.Get(committed)
	if failure := stored.Err(); failure != nil {
		return failure
	}
	if data := stored.OK().Some(); data != nil {
		if kept, sound := read(data.Slice()); sound && kept.Revision == revision {
			return nil
		}
	}
	return &stale
}

func save(snapshot types.Snapshot) saved {
	if failure := allowed("os.session#Session", "Save"); failure != nil {
		return cm.Err[saved](*failure)
	}
	if failure := current(string(snapshot.Revision)); failure != nil {
		return cm.Err[saved](*failure)
	}
	checkpoint := files.Checkpoint()
	if failure := checkpoint.Err(); failure != nil {
		return cm.Err[saved](*failure)
	}
	kept := record{Focused: (*string)(snapshot.Focused.Some()), Terminals: snapshot.Terminals, Windows: snapshot.Windows}
	revision, body, sound := commit(kept, string(*checkpoint.OK()))
	if !sound {
		return cm.Err[saved](invalid)
	}
	put := storage.Put(cm.ToList(body), committed)
	if failure := put.Err(); failure != nil {
		return cm.Err[saved](*failure)
	}
	return cm.OK[saved](types.ID(revision))
}

func restore() restored {
	if failure := allowed("os.session#Session", "Restore"); failure != nil {
		return cm.Err[restored](*failure)
	}
	stored := storage.Get(committed)
	if failure := stored.Err(); failure != nil {
		return cm.Err[restored](*failure)
	}
	data := stored.OK().Some()
	if data == nil {
		return cm.OK[restored](cm.None[types.Snapshot]())
	}
	kept, sound := read(data.Slice())
	if !sound {
		return cm.Err[restored](invalid)
	}
	reverted := files.Restore(files.ID(kept.FilesRevision))
	if failure := reverted.Err(); failure != nil {
		return cm.Err[restored](*failure)
	}
	focused := cm.None[types.ID]()
	if kept.Focused != nil {
		focused = cm.Some(types.ID(*kept.Focused))
	}
	snapshot := types.Snapshot{FilesRevision: types.ID(kept.FilesRevision), Focused: focused, Revision: types.ID(kept.Revision), Terminals: kept.Terminals, Windows: kept.Windows}
	return cm.OK[restored](cm.Some(snapshot))
}

func init() {
	session.Exports.Save = contracts.Serve1(save)
	session.Exports.Restore = contracts.Serve0(restore)
}
