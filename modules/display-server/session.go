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
	saved    = cm.Result[types.Error, struct{}, types.Error]
	restored = cm.Result[session.OptionSnapshotShape, cm.Option[types.Snapshot], types.Error]
)

var invalid = types.ErrorRejected(types.Rejected{Reason: types.ReasonInvalid})

func save(snapshot types.Snapshot) saved {
	if failure := allowed("os.session#Session", "Save"); failure != nil {
		return cm.Err[saved](*failure)
	}
	checkpoint := files.Checkpoint()
	if failure := checkpoint.Err(); failure != nil {
		return cm.Err[saved](*failure)
	}
	kept := record{Focused: (*string)(snapshot.Focused.Some()), Terminals: snapshot.Terminals, Windows: snapshot.Windows}
	body, sound := commit(kept, string(*checkpoint.OK()))
	if !sound {
		return cm.Err[saved](invalid)
	}
	return storage.Put(cm.ToList(body), committed)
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
