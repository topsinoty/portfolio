package core

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type Files struct {
	persistence        Persistence
	authority          Authority
	published          Tree
	workingDirectories workingDirectories
}

func New(persistence Persistence, authority Authority) *Files {
	return &Files{
		persistence:        persistence,
		authority:          authority,
		workingDirectories: workingDirectories{},
	}
}

func (files *Files) loadTree() (Tree, error) {
	if files.published != nil {
		return files.published, nil
	}

	tree, found, err := files.persistence.Load()

	if err != nil {
		return nil, err
	}

	if !found {
		tree = initialTree()
	}

	if err := tree.validate(); err != nil {
		return nil, err
	}

	files.published = tree

	return tree, nil
}

func (files *Files) commit(next Tree) error {
	err := files.persistence.Save(next)

	if err == nil {
		files.published = next
	}

	if _, interrupted := errors.AsType[values.Ending](err); interrupted {
		files.published = nil
	}

	return err
}
