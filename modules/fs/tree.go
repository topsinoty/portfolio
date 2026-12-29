package main

import (
	"encoding/base64"
	"maps"
	"path"
	"path/filepath"
	"slices"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type node struct {
	directory bool
	data      []byte
}

type tree map[string]node

func newTree() tree {
	return tree{"/": {directory: true}, "/home": {directory: true}}
}

func (nodes tree) isDirectory(name string) bool {
	return nodes[name].directory
}

func (nodes tree) refusal(name string) error {
	if _, present := nodes[name]; present {
		return values.Invalid
	}

	return values.Missing
}

func resolve(base, relative string) (string, error) {
	if !path.IsAbs(relative) {
		relative = base + "/" + relative
	}

	inside := path.Clean("./" + relative)

	if !filepath.IsLocal(inside) {
		return "", values.Denied
	}

	return path.Join("/", inside), nil
}

func decode(bytes []byte) (tree, error) {
	stored, err := input.JSON[map[string]*string](bytes, "required")

	if err != nil {
		return nil, err
	}

	nodes := tree{}

	for _, name := range slices.Sorted(maps.Keys(stored)) {
		canonical, err := resolve("/", name)

		if err != nil {
			return nil, err
		}

		if canonical != name {
			return nil, values.Invalid
		}

		text := stored[name]

		if text == nil {
			nodes[name] = node{directory: true}
			continue
		}

		data, err := base64.StdEncoding.DecodeString(*text)

		if err != nil {
			return nil, values.Invalid
		}

		nodes[name] = node{data: data}
	}

	for name := range nodes {
		if !nodes.isDirectory(path.Dir(name)) {
			return nil, values.Invalid
		}
	}

	return nodes, nil
}

func encode(nodes tree) []byte {
	stored := map[string]*string{}

	for name, found := range nodes {
		stored[name] = nil

		if !found.directory {
			text := base64.StdEncoding.EncodeToString(found.data)
			stored[name] = &text
		}
	}

	return values.Encode(stored)
}
