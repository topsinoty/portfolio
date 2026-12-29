//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-server/display-server"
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

func current(revision string) *types.Error {
	if revision == "" {
		return nil
	}

	stored := storage.Get(committed)

	if failure := stored.Err(); failure != nil {
		return failure
	}

	if data := stored.OK().Some(); data != nil {
		if kept, sound := displayserver.Read(data.Slice()); sound && kept.Revision == revision {
			return nil
		}
	}

	return wire.Rejected(types.ReasonConflict)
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

	kept := displayserver.Record{
		Focused:   (*string)(snapshot.Focused.Some()),
		Terminals: snapshot.Terminals,
		Windows:   snapshot.Windows,
	}

	revision, body, sound := displayserver.Commit(kept, string(*checkpoint.OK()))

	if !sound {
		return cm.Err[saved](*wire.Rejected(types.ReasonInvalid))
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

	kept, sound := displayserver.Read(data.Slice())

	if !sound {
		return cm.Err[restored](*wire.Rejected(types.ReasonInvalid))
	}

	reverted := files.Restore(files.ID(kept.FilesRevision))

	if failure := reverted.Err(); failure != nil {
		return cm.Err[restored](*failure)
	}

	focused := cm.None[types.ID]()

	if kept.Focused != nil {
		focused = cm.Some(types.ID(*kept.Focused))
	}

	snapshot := types.Snapshot{
		FilesRevision: types.ID(kept.FilesRevision),
		Focused:       focused,
		Revision:      types.ID(kept.Revision),
		Terminals:     kept.Terminals,
		Windows:       kept.Windows,
	}

	return cm.OK[restored](cm.Some(snapshot))
}

func init() {
	session.Exports.Save = contracts.Serve1(save)
	session.Exports.Restore = contracts.Serve0(restore)
}
