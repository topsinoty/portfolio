package fs

import (
	"encoding/base64"
	"maps"
	"slices"
	"strings"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type Node struct {
	Directory bool
	Data      []byte
}

type Tree map[string]Node

func Resolve(base, path string) (string, values.Failure) {
	joined := path

	if !strings.HasPrefix(path, "/") {
		joined = base + "/" + path
	}

	var parts []string

	for _, part := range strings.Split(joined, "/") {
		switch part {
		case "", ".":
		case "..":
			if len(parts) == 0 {
				return "", values.Rejected(values.Denied)
			}

			parts = parts[:len(parts)-1]
		default:
			parts = append(parts, part)
		}
	}

	return "/" + strings.Join(parts, "/"), values.Failure{}
}

func Parent(path string) string {
	at := strings.LastIndex(path, "/")

	if at <= 0 {
		return "/"
	}

	return path[:at]
}

func (nodes Tree) IsDirectory(path string) bool {
	found, present := nodes[path]

	return present && found.Directory
}

func Decode(bytes []byte) (Tree, values.Failure) {
	stored, failure := input.JSON[map[string]*string](bytes, "required")

	if failure.Failed {
		return Tree{}, failure
	}

	nodes := Tree{}

	for _, path := range slices.Sorted(maps.Keys(stored)) {
		value := stored[path]

		canonical, failure := Resolve("/", path)

		if failure.Failed {
			return Tree{}, failure
		}

		if canonical != path {
			return Tree{}, values.Rejected(values.Invalid)
		}

		found := Node{Directory: value == nil}

		if value != nil {
			data, err := base64.StdEncoding.DecodeString(*value)

			if err != nil {
				return Tree{}, values.Rejected(values.Invalid)
			}

			found.Data = data
		}

		nodes[path] = found
	}

	for path := range nodes {
		if !nodes.IsDirectory(Parent(path)) {
			return Tree{}, values.Rejected(values.Invalid)
		}
	}

	return nodes, values.Failure{}
}

func Layout() Tree {
	return Tree{"/": {Directory: true}, "/home": {Directory: true}}
}

func Encode(nodes Tree) []byte {
	stored := map[string]*string{}

	for path, found := range nodes {
		stored[path] = nil

		if !found.Directory {
			data := base64.StdEncoding.EncodeToString(found.Data)
			stored[path] = &data
		}
	}

	return values.Encode(stored)
}
