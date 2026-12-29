package core

type Storage interface {
	Load() (Installed, error)
	Save(installed Installed) error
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
