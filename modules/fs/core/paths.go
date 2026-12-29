package core

import (
	"io/fs"
	"path"

	"topsinoty.com/modules/contracts/values"
)

const root = "/"

type workingDirectories map[string]string

func (directories workingDirectories) resolve(process, given string) (string, error) {
	if directory, changed := directories[process]; changed {
		return resolve(directory, given)
	}

	return resolve(root, given)
}

func (directories workingDirectories) change(process, directory string) {
	if directory == root {
		delete(directories, process)
	} else {
		directories[process] = directory
	}
}

func resolve(base, given string) (string, error) {
	if !path.IsAbs(given) {
		given = base + "/" + given
	}

	inside := path.Clean("./" + given)

	if !fs.ValidPath(inside) {
		return "", values.Denied
	}

	return path.Join(root, inside), nil
}
