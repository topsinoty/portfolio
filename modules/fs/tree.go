package main

import (
	"encoding/base64"
	"encoding/json"
	"maps"
	"slices"
	"strings"
)

type refusal uint8

const (
	invalid refusal = iota
	denied
)

func (refusal) Error() string {
	return "refused"
}

type node struct {
	directory bool
	data      []byte
}

type tree map[string]node

func resolve(base, path string) (string, error) {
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
				return "", denied
			}
			parts = parts[:len(parts)-1]
		default:
			parts = append(parts, part)
		}
	}
	return "/" + strings.Join(parts, "/"), nil
}

func parent(path string) string {
	at := strings.LastIndex(path, "/")
	if at <= 0 {
		return "/"
	}
	return path[:at]
}

func (nodes tree) isDirectory(path string) bool {
	found, present := nodes[path]
	return present && found.directory
}

func decode(bytes []byte) (tree, error) {
	var stored map[string]*string
	if json.Unmarshal(bytes, &stored) != nil || stored == nil {
		return tree{}, invalid
	}
	nodes := tree{}
	for _, path := range slices.Sorted(maps.Keys(stored)) {
		value := stored[path]
		canonical, err := resolve("/", path)
		if err != nil {
			return tree{}, err
		}
		if canonical != path {
			return tree{}, invalid
		}
		found := node{directory: value == nil}
		if value != nil {
			data, err := base64.StdEncoding.DecodeString(*value)
			if err != nil {
				return tree{}, invalid
			}
			found.data = data
		}
		nodes[path] = found
	}
	for path := range nodes {
		if !nodes.isDirectory(parent(path)) {
			return tree{}, invalid
		}
	}
	return nodes, nil
}

func main() {}
