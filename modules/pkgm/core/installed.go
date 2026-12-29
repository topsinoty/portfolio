package core

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Installed map[string][]byte

func (installed Installed) artifact(module string) ([]byte, error) {
	artifact, present := installed[module]

	if !present {
		return nil, values.Missing
	}

	return artifact, nil
}

func (installed Installed) modules() []string {
	return slices.Sorted(maps.Keys(installed))
}

func (installed Installed) with(module string, artifact []byte) Installed {
	next := maps.Clone(installed)
	next[module] = artifact

	return next
}

func (installed Installed) without(module string) Installed {
	next := maps.Clone(installed)
	delete(next, module)

	return next
}
