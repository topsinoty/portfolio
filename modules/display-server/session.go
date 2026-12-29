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
	kept     = cm.Option[types.Snapshot]
	restored = cm.Result[session.OptionSnapshotShape, kept, types.Error]
)

func current(revision string) *types.Error {
	if revision == "" {
		return nil
	}

	stored, failure := wire.Take(storage.Get(committed))

	if failure != nil {
		return failure
	}

	if data := stored.Some(); data != nil {
		if found, sound := displayserver.Read(data.Slice()); sound && found.Revision == revision {
			return nil
		}
	}

	return wire.Rejected(types.ReasonConflict)
}

func save(snapshot types.Snapshot) (types.ID, *types.Error) {
	if failure := allowed("os.session#Session", "Save"); failure != nil {
		return "", failure
	}

	if failure := current(string(snapshot.Revision)); failure != nil {
		return "", failure
	}

	checkpoint, failure := wire.Take(files.Checkpoint())

	if failure != nil {
		return "", failure
	}

	record := displayserver.Record{
		Focused:   (*string)(snapshot.Focused.Some()),
		Terminals: snapshot.Terminals,
		Windows:   snapshot.Windows,
	}

	revision, body, sound := displayserver.Commit(record, string(checkpoint))

	if !sound {
		return "", wire.Rejected(types.ReasonInvalid)
	}

	_, failure = wire.Take(storage.Put(cm.ToList(body), committed))

	return types.ID(revision), failure
}

func restore() (kept, *types.Error) {
	if failure := allowed("os.session#Session", "Restore"); failure != nil {
		return kept{}, failure
	}

	stored, failure := wire.Take(storage.Get(committed))

	if failure != nil {
		return kept{}, failure
	}

	data := stored.Some()

	if data == nil {
		return kept{}, nil
	}

	record, sound := displayserver.Read(data.Slice())

	if !sound {
		return kept{}, wire.Rejected(types.ReasonInvalid)
	}

	if _, failure := wire.Take(files.Restore(files.ID(record.FilesRevision))); failure != nil {
		return kept{}, failure
	}

	return cm.Some(types.Snapshot{
		FilesRevision: types.ID(record.FilesRevision),
		Focused:       wire.Optional((*types.ID)(record.Focused)),
		Revision:      types.ID(record.Revision),
		Terminals:     record.Terminals,
		Windows:       record.Windows,
	}), nil
}

func init() {
	session.Exports.Save = contracts.Serve1(func(snapshot types.Snapshot) wire.Named {
		return wire.Answer[wire.Named](save(snapshot))
	})

	session.Exports.Restore = contracts.Serve0(func() restored {
		return wire.Answer[restored](restore())
	})
}
