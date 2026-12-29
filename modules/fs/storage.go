package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/types"
)

const (
	currentKey   types.ID = "files/tree"
	revisionKeys types.ID = "files/revisions/"
)

var loaded tree

func live() (tree, error) {
	if loaded != nil {
		return loaded, nil
	}

	stored, err := wire.Take(storage.Get(currentKey))

	if err != nil {
		return nil, err
	}

	nodes := newTree()

	if bytes := stored.Some(); bytes != nil {
		nodes, err = decode(bytes.Slice())

		if err != nil {
			return nil, err
		}
	}

	loaded = nodes

	return nodes, nil
}

func commit(nodes tree) error {
	err := wire.Ended(storage.Put(cm.ToList(encode(nodes)), currentKey))

	if err == nil {
		loaded = nodes
	}

	return err
}

func checkpoint() (types.ID, error) {
	if err := caller.Allowed(policy, "/", "Checkpoint"); err != nil {
		return "", err
	}

	nodes, err := live()

	if err != nil {
		return "", err
	}

	bytes := encode(nodes)
	revision := types.ID(values.Pin(bytes))

	return revision, wire.Ended(storage.Put(cm.ToList(bytes), revisionKeys+revision))
}

func restore(revision types.ID) error {
	if err := caller.Allowed(policy, "/", "Restore"); err != nil {
		return err
	}

	stored, err := wire.Take(storage.Get(revisionKeys + revision))

	if err != nil {
		return err
	}

	bytes := stored.Some()

	if bytes == nil {
		return values.Missing
	}

	if values.Pin(bytes.Slice()) != string(revision) {
		return values.Invalid
	}

	nodes, err := decode(bytes.Slice())

	if err != nil {
		return err
	}

	return commit(nodes)
}
