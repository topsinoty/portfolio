package core

type Status struct {
	Directory bool
	Size      int
}

type admission struct {
	process string
	target  string
	tree    Tree
}

func (files *Files) admit(operation, path string) (admission, error) {
	caller, err := files.authority.Caller()

	if err != nil {
		return admission{}, err
	}

	target, err := files.workingDirectories.resolve(caller.Process, path)

	if err != nil {
		return admission{}, err
	}

	if err := caller.Authorize(target, operation); err != nil {
		return admission{}, err
	}

	tree, err := files.loadTree()

	return admission{process: caller.Process, target: target, tree: tree}, err
}

func (files *Files) Read(path string) ([]byte, error) {
	admitted, err := files.admit("Read", path)

	if err != nil {
		return nil, err
	}

	return admitted.tree.contents(admitted.target)
}

func (files *Files) Write(path string, contents []byte) error {
	admitted, err := files.admit("Write", path)

	if err != nil {
		return err
	}

	next, err := admitted.tree.withFile(admitted.target, contents)

	if err != nil {
		return err
	}

	return files.commit(next)
}

func (files *Files) Stat(path string) (Status, error) {
	admitted, err := files.admit("Stat", path)

	if err != nil {
		return Status{}, err
	}

	found, err := admitted.tree.node(admitted.target)

	return Status{Directory: found.Directory, Size: len(found.Contents)}, err
}

func (files *Files) List(path string) ([]Entry, error) {
	admitted, err := files.admit("List", path)

	if err != nil {
		return nil, err
	}

	return admitted.tree.entries(admitted.target)
}

func (files *Files) Chdir(path string) (string, error) {
	admitted, err := files.admit("Chdir", path)

	if err != nil {
		return "", err
	}

	if err := admitted.tree.requireDirectory(admitted.target); err != nil {
		return "", err
	}

	files.workingDirectories.change(admitted.process, admitted.target)

	return admitted.target, nil
}
