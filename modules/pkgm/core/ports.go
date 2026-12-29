package core

type Storage interface {
	Installed() (modules []string, err error)
	Artifact(module string) ([]byte, error)
	Retain(module string, artifact []byte) error
	Release(module string) error
}

type Loader[Manifest any] interface {
	Inspect(artifact []byte) (Verified[Manifest], error)
	Stage(artifact []byte) (module string, err error)
	Unstage(module string) error
	Activate(module string) (instance string, err error)
}

type Verified[Manifest any] struct {
	Module   string
	Manifest Manifest
}

type Authority interface {
	Authorize(operation string) error
}
