package core

import (
	"maps"
	"path"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Node struct {
	Directory bool
	Contents  []byte
}

type Tree map[string]Node

type Entry struct {
	Name      string
	Directory bool
}

func initialTree() Tree {
	return Tree{root: {Directory: true}, "/home": {Directory: true}}
}

func (tree Tree) validate() error {
	if !tree[root].Directory {
		return values.Invalid
	}

	for name := range tree {
		canonical, err := resolve(root, name)

		if err != nil || canonical != name || !tree[path.Dir(name)].Directory {
			return values.Invalid
		}
	}

	return nil
}

func (tree Tree) node(name string) (Node, error) {
	found, present := tree[name]

	if !present {
		return Node{}, values.Missing
	}

	return found, nil
}

func (tree Tree) contents(name string) ([]byte, error) {
	found, err := tree.node(name)

	if err != nil {
		return nil, err
	}

	if found.Directory {
		return nil, values.Invalid
	}

	return found.Contents, nil
}

func (tree Tree) requireDirectory(name string) error {
	found, err := tree.node(name)

	if err != nil {
		return err
	}

	if !found.Directory {
		return values.Invalid
	}

	return nil
}

func (tree Tree) entries(directory string) ([]Entry, error) {
	if err := tree.requireDirectory(directory); err != nil {
		return nil, err
	}

	var children []Entry

	for _, name := range slices.Sorted(maps.Keys(tree)) {
		if name != root && path.Dir(name) == directory {
			children = append(children, Entry{Name: path.Base(name), Directory: tree[name].Directory})
		}
	}

	return children, nil
}

func (tree Tree) withFile(name string, contents []byte) (Tree, error) {
	if tree[name].Directory {
		return nil, values.Conflict
	}

	if err := tree.requireDirectory(path.Dir(name)); err != nil {
		return nil, err
	}

	next := maps.Clone(tree)
	next[name] = Node{Contents: contents}

	return next, nil
}
