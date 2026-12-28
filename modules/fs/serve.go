//go:build tinygo.wasm

package main

import (
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"

	"go.bytecodealliance.org/cm"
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
	loaded  tree
	working = map[string]string{}
	reasons = map[refusal]types.Reason{invalid: types.ReasonInvalid, denied: types.ReasonDenied}
)

func rejected(reason types.Reason) *types.Error {
	found := types.ErrorRejected(types.Rejected{Reason: reason})
	return &found
}

func refused(err error) *types.Error {
	var found refusal
	errors.As(err, &found)
	return rejected(reasons[found])
}

func layout() tree {
	return tree{"/": {directory: true}, "/home": {directory: true}}
}

func encode(nodes tree) []byte {
	stored := map[string]json.RawMessage{}
	for path, found := range nodes {
		stored[path] = json.RawMessage("null")
		if !found.directory {
			stored[path], _ = json.Marshal(base64.StdEncoding.EncodeToString(found.data))
		}
	}
	bytes, _ := json.Marshal(stored)
	return bytes
}

func revision(bytes []byte) string {
	digest := sha256.Sum256(bytes)
	return "sha256:" + hex.EncodeToString(digest[:])
}

func live() (tree, *types.Error) {
	if loaded != nil {
		return loaded, nil
	}
	stored := storage.Get(current)
	if failure := stored.Err(); failure != nil {
		return tree{}, failure
	}
	nodes := layout()
	if bytes := stored.OK().Some(); bytes != nil {
		decoded, err := decode(bytes.Slice())
		if err != nil {
			return tree{}, refused(err)
		}
		nodes = decoded
	}
	loaded = nodes
	return nodes, nil
}

func commit(nodes tree) *types.Error {
	put := storage.Put(cm.ToList(encode(nodes)), current)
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
	target, err := resolve(base, string(relative))
	if err != nil {
		return "", "", refused(err)
	}
	return asking.Process, target, asking.Check(policy, target, action)
}
