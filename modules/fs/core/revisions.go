package core

func (files *Files) Checkpoint() (string, error) {
	admitted, err := files.admit("Checkpoint", root)

	if err != nil {
		return "", err
	}

	return files.persistence.Retain(admitted.tree)
}

func (files *Files) Restore(revision string) error {
	caller, err := files.authority.Caller()

	if err != nil {
		return err
	}

	if err := caller.Authorize(root, "Restore"); err != nil {
		return err
	}

	tree, err := files.persistence.Retrieve(revision)

	if err != nil {
		return err
	}

	if err := tree.validate(); err != nil {
		return err
	}

	return files.commit(tree)
}
