package loader

import (
	"cmp"
	"errors"
	"iter"
	"maps"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

type choices map[values.Contract]string

func (staging *Staging) Choose(role values.Contract, module string) error {
	stage, err := staging.find(module)

	if err != nil || !slices.Contains(stage.Manifest.Exports, role) {
		return values.Invalid
	}

	staging.choices[role] = module

	return nil
}

func (staging *Staging) chooseForAll(roles []values.Contract, module string) (previous choices) {
	previous = choices{}

	for _, role := range roles {
		previous[role] = staging.choices[role]
		staging.choices[role] = module
	}

	return previous
}

func (staging *Staging) restore(previous choices) {
	for role, module := range previous {
		if module == "" {
			delete(staging.choices, role)
		} else {
			staging.choices[role] = module
		}
	}
}

func (staging *Staging) moduleFor(role values.Contract) (string, error) {
	if chosen, found := staging.choices[role]; found {
		return chosen, nil
	}

	exports := func(stage Stage) bool { return slices.Contains(stage.Manifest.Exports, role) }

	module, err := staging.onlyModule(func(stage Stage) bool { return stage.origin == seeded && exports(stage) })

	if errors.Is(err, values.Missing) {
		return staging.onlyModule(exports)
	}

	return module, err
}

func (staging *Staging) moduleNamed(name, service string) (string, error) {
	return staging.onlyModule(func(stage Stage) bool {
		return stage.Manifest.Name == name && stage.Manifest.exportsService(service)
	})
}

func (staging *Staging) onlyModule(matches func(Stage) bool) (string, error) {
	var matching []string

	for module, stage := range staging.staged {
		if matches(stage) {
			matching = append(matching, module)
		}
	}

	return only(matching)
}

func (staging *Staging) rolesFilledBy(stage Stage) []string {
	var filled []string

	for _, exported := range stage.Manifest.Exports {
		if filling, err := staging.moduleFor(exported); err == nil && filling == stage.Module {
			filled = append(filled, exported.Service)
		}
	}

	return filled
}

func (staging *Staging) fills(module, service string) bool {
	for _, release := range staging.releases() {
		if release.Contract.Service != service {
			continue
		}

		if filling, err := staging.moduleFor(release.Contract); err == nil && filling == module {
			return true
		}
	}

	return false
}

func only[T any](matching []T) (T, error) {
	var none T

	switch len(matching) {
	case 0:
		return none, values.Missing
	case 1:
		return matching[0], nil
	}

	return none, values.Conflict
}

func ordered[K cmp.Ordered, V any](found map[K]V) iter.Seq2[K, V] {
	return func(yield func(K, V) bool) {
		for _, key := range slices.Sorted(maps.Keys(found)) {
			if !yield(key, found[key]) {
				return
			}
		}
	}
}
