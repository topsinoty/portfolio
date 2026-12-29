package main

import (
	"maps"
	"path"
	"slices"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/provide/files"
	"topsinoty.com/os/share/contracts/types"
)

var workingDirectories = map[string]string{}

func read(relative types.ID) (cm.List[uint8], error) {
	nodes, target, err := open(relative, "Read")

	if err != nil {
		return cm.List[uint8]{}, err
	}

	found, present := nodes[target]

	if !present || found.directory {
		return cm.List[uint8]{}, nodes.refusal(target)
	}

	return cm.ToList(found.data), nil
}

func write(data cm.List[uint8], relative types.ID) error {
	nodes, target, err := open(relative, "Write")

	if err != nil {
		return err
	}

	if nodes.isDirectory(target) {
		return values.Conflict
	}

	parent := path.Dir(target)

	if !nodes.isDirectory(parent) {
		return nodes.refusal(parent)
	}

	next := maps.Clone(nodes)
	next[target] = node{data: data.Slice()}

	return commit(next)
}

func stat(relative types.ID) (files.StatOutput, error) {
	nodes, target, err := open(relative, "Stat")

	if err != nil {
		return files.StatOutput{}, err
	}

	found, present := nodes[target]

	if !present {
		return files.StatOutput{}, values.Missing
	}

	return files.StatOutput{Directory: found.directory, Size: files.ByteCount(len(found.data))}, nil
}

func list(relative types.ID) (types.Entries, error) {
	nodes, target, err := open(relative, "List")

	if err != nil {
		return types.Entries{}, err
	}

	if !nodes.isDirectory(target) {
		return types.Entries{}, nodes.refusal(target)
	}

	var children []types.FileEntry

	for _, name := range slices.Sorted(maps.Keys(nodes)) {
		if name != target && path.Dir(name) == target {
			children = append(children, types.FileEntry{
				Name:      types.ID(path.Base(name)),
				Directory: nodes[name].directory,
			})
		}
	}

	return types.Entries(cm.ToList(children)), nil
}

func open(relative types.ID, action string) (tree, string, error) {
	_, target, err := locate(relative, action)

	if err != nil {
		return nil, "", err
	}

	nodes, err := live()

	return nodes, target, err
}

func chdir(relative types.ID) (types.ID, error) {
	process, target, err := locate(relative, "Chdir")

	if err != nil {
		return "", err
	}

	nodes, err := live()

	if err != nil {
		return "", err
	}

	if !nodes.isDirectory(target) {
		return "", nodes.refusal(target)
	}

	workingDirectories[process] = target

	return types.ID(target), nil
}

func locate(relative types.ID, action string) (process, target string, err error) {
	asking, err := caller.Current()

	if err != nil {
		return "", "", err
	}

	base, present := workingDirectories[asking.Process]

	if !present {
		base = "/"
	}

	target, err = resolve(base, string(relative))

	if err != nil {
		return "", "", err
	}

	return asking.Process, target, asking.Check(policy, target, action)
}
