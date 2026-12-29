//go:build tinygo.wasm

package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/fs/fs"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/types"
)

const current = "files/tree"

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

var (
	loaded  fs.Tree
	working = map[string]string{}
)

func live() (fs.Tree, error) {
	if loaded != nil {
		return loaded, nil
	}

	stored, err := wire.Take(storage.Get(current))

	if err != nil {
		return fs.Tree{}, err
	}

	nodes := fs.Layout()

	if bytes := stored.Some(); bytes != nil {
		decoded, err := fs.Decode(bytes.Slice())

		if err != nil {
			return fs.Tree{}, err
		}

		nodes = decoded
	}

	loaded = nodes

	return nodes, nil
}

func commit(nodes fs.Tree) error {
	_, err := wire.Take(storage.Put(cm.ToList(fs.Encode(nodes)), current))

	if err == nil {
		loaded = nodes
	}

	return err
}

func located(relative types.ID, action string) (string, string, error) {
	asking, err := caller.Current()

	if err != nil {
		return "", "", err
	}

	base, present := working[asking.Process]

	if !present {
		base = "/"
	}

	target, refused := fs.Resolve(base, string(relative))

	if refused != nil {
		return "", "", refused
	}

	return asking.Process, target, asking.Check(policy, target, action)
}

func opened(relative types.ID, action string) (fs.Tree, string, error) {
	_, target, err := located(relative, action)

	if err != nil {
		return fs.Tree{}, "", err
	}

	nodes, err := live()

	return nodes, target, err
}
