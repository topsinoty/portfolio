//go:build tinygo.wasm

package main

import (
	_ "embed"
	"errors"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/fs/fs"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/provide/files"
	"topsinoty.com/os/share/contracts/types"
)

const current = "files/tree"

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

var (
	loaded  fs.Tree
	working = map[string]string{}
	reasons = map[fs.Refusal]types.Reason{fs.Invalid: types.ReasonInvalid, fs.Denied: types.ReasonDenied}
)

func refused(err error) *types.Error {
	var found fs.Refusal
	errors.As(err, &found)

	return wire.Rejected(reasons[found])
}

func live() (fs.Tree, *types.Error) {
	if loaded != nil {
		return loaded, nil
	}

	stored := storage.Get(current)

	if failure := stored.Err(); failure != nil {
		return fs.Tree{}, failure
	}

	nodes := fs.Layout()

	if bytes := stored.OK().Some(); bytes != nil {
		decoded, err := fs.Decode(bytes.Slice())

		if err != nil {
			return fs.Tree{}, refused(err)
		}

		nodes = decoded
	}

	loaded = nodes

	return nodes, nil
}

func commit(nodes fs.Tree) *types.Error {
	put := storage.Put(cm.ToList(fs.Encode(nodes)), current)

	if failure := put.Err(); failure != nil {
		return failure
	}

	loaded = nodes

	return nil
}

func located(relative files.ID, action string) (string, string, *types.Error) {
	asking, failure := caller.Current()

	if failure != nil {
		return "", "", failure
	}

	base, present := working[asking.Process]

	if !present {
		base = "/"
	}

	target, err := fs.Resolve(base, string(relative))

	if err != nil {
		return "", "", refused(err)
	}

	return asking.Process, target, asking.Check(policy, target, action)
}
