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

func live() (fs.Tree, *types.Error) {
	if loaded != nil {
		return loaded, nil
	}

	stored, failure := wire.Take(storage.Get(current))

	if failure != nil {
		return fs.Tree{}, failure
	}

	nodes := fs.Layout()

	if bytes := stored.Some(); bytes != nil {
		decoded, broken := fs.Decode(bytes.Slice())

		if broken.Failed {
			return fs.Tree{}, wire.Refusal(broken)
		}

		nodes = decoded
	}

	loaded = nodes

	return nodes, nil
}

func commit(nodes fs.Tree) *types.Error {
	_, failure := wire.Take(storage.Put(cm.ToList(fs.Encode(nodes)), current))

	if failure == nil {
		loaded = nodes
	}

	return failure
}

func located(relative types.ID, action string) (string, string, *types.Error) {
	asking, failure := caller.Current()

	if failure != nil {
		return "", "", failure
	}

	base, present := working[asking.Process]

	if !present {
		base = "/"
	}

	target, refused := fs.Resolve(base, string(relative))

	if refused.Failed {
		return "", "", wire.Refusal(refused)
	}

	return asking.Process, target, asking.Check(policy, target, action)
}

func opened(relative types.ID, action string) (fs.Tree, string, *types.Error) {
	_, target, failure := located(relative, action)

	if failure != nil {
		return fs.Tree{}, "", failure
	}

	nodes, failure := live()

	return nodes, target, failure
}
