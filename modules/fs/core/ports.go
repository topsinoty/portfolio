package core

type Persistence interface {
	Load() (tree Tree, found bool, err error)
	Save(tree Tree) error
	Retain(tree Tree) (revision string, err error)
	Retrieve(revision string) (Tree, error)
}

type Authority interface {
	Caller() (Caller, error)
}

type Caller struct {
	Process   string
	Authorize func(path, operation string) error
}
