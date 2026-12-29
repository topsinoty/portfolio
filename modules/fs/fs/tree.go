package fs

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"maps"
	"slices"
	"strings"
)

type Refusal uint8

const (
	Invalid Refusal = iota
	Denied
)

func (Refusal) Error() string {
	return "refused"
}

type Node struct {
	Directory bool
	Data      []byte
}

type Tree map[string]Node

func Resolve(base, path string) (string, error) {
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
				return "", Denied
			}

			parts = parts[:len(parts)-1]
		default:
			parts = append(parts, part)
		}
	}

	return "/" + strings.Join(parts, "/"), nil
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

func Decode(bytes []byte) (Tree, error) {
	var stored map[string]*string

	if json.Unmarshal(bytes, &stored) != nil || stored == nil {
		return Tree{}, Invalid
	}

	nodes := Tree{}

	for _, path := range slices.Sorted(maps.Keys(stored)) {
		value := stored[path]

		canonical, err := Resolve("/", path)

		if err != nil {
			return Tree{}, err
		}

		if canonical != path {
			return Tree{}, Invalid
		}

		found := Node{Directory: value == nil}

		if value != nil {
			data, err := base64.StdEncoding.DecodeString(*value)

			if err != nil {
				return Tree{}, Invalid
			}

			found.Data = data
		}

		nodes[path] = found
	}

	for path := range nodes {
		if !nodes.IsDirectory(Parent(path)) {
			return Tree{}, Invalid
		}
	}

	return nodes, nil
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

	bytes, _ := json.Marshal(stored)

	return bytes
}

func Revision(bytes []byte) string {
	digest := sha256.Sum256(bytes)

	return "sha256:" + hex.EncodeToString(digest[:])
}
