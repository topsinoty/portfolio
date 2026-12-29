//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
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

func current(revision string) error {
	if revision == "" {
		return nil
	}

	stored, err := wire.Take(storage.Get(committed))

	if err != nil {
		return err
	}

	if data := stored.Some(); data != nil {
		if found, sound := displayserver.Read(data.Slice()); sound && found.Revision == revision {
			return nil
		}
	}

	return values.Conflict
}

func save(snapshot types.Snapshot) (types.ID, error) {
	if err := allowed("os.session#Session", "Save"); err != nil {
		return "", err
	}

	if err := current(string(snapshot.Revision)); err != nil {
		return "", err
	}

	checkpoint, err := wire.Take(files.Checkpoint())

	if err != nil {
		return "", err
	}

	record := displayserver.Record{
		Focused:   (*string)(snapshot.Focused.Some()),
		Terminals: snapshot.Terminals,
		Windows:   snapshot.Windows,
	}

	revision, body, sound := displayserver.Commit(record, string(checkpoint))

	if !sound {
		return "", values.Invalid
	}

	_, err = wire.Take(storage.Put(cm.ToList(body), committed))

	return types.ID(revision), err
}

func restore() (kept, error) {
	if err := allowed("os.session#Session", "Restore"); err != nil {
		return kept{}, err
	}

	stored, err := wire.Take(storage.Get(committed))

	if err != nil {
		return kept{}, err
	}

	data := stored.Some()

	if data == nil {
		return kept{}, nil
	}

	record, sound := displayserver.Read(data.Slice())

	if !sound {
		return kept{}, values.Invalid
	}

	if _, err := wire.Take(files.Restore(files.ID(record.FilesRevision))); err != nil {
		return kept{}, err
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
	session.Exports.Save = contracts.Serve1(func(snapshot types.Snapshot) wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](save(snapshot))
	})

	session.Exports.Restore = contracts.Serve0(func() restored {
		return wire.Answer[restored](restore())
	})
}
