package main

import (
	"bytes"
	"encoding/json"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/files"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/types"
)

const committed = storage.ID("session/committed")

type surface struct {
	Field *types.Field `json:"field"`
	Text  string       `json:"text"`
	Title string       `json:"title"`
}

type record struct {
	FilesRevision files.Revision     `json:"files-revision"`
	Focused       *types.ID          `json:"focused"`
	Pin           string             `json:"pin"`
	Revision      string             `json:"revision"`
	Surfaces      map[string]surface `json:"surfaces"`
	Windows       types.Windows      `json:"windows"`
}

var serving map[string]string

func (kept record) surface(key string) cm.Option[types.Surface] {
	found, present := kept.Surfaces[key]

	if !present {
		return cm.None[types.Surface]()
	}

	return cm.Some(types.Surface{
		Field: wire.Optional(found.Field),
		Text:  found.Text,
		Title: found.Title,
	})
}

func (kept record) sealed() []byte {
	kept.Pin = ""
	kept.Pin = values.Pin(values.Encode(kept))

	return values.Encode(kept)
}

func load() (record, error) {
	stored, err := wire.Take(storage.Get(committed))

	if err != nil {
		return record{}, err
	}

	data := stored.Some()

	if data == nil {
		return record{}, nil
	}

	var kept record

	if json.Unmarshal(data.Slice(), &kept) != nil || !bytes.Equal(kept.sealed(), data.Slice()) {
		return record{}, values.Invalid
	}

	return kept, nil
}

func publish(next record, processes map[string]string) error {
	checkpoint, err := wire.Take(files.Checkpoint())

	if err != nil {
		return err
	}

	next.FilesRevision = checkpoint

	if err := wire.Ended(storage.Put(cm.ToList(next.sealed()), committed)); err != nil {
		return err
	}

	serving = processes

	return show(next)
}
