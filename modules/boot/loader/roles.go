package loader

import (
	"cmp"
	"iter"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (staging *Staging) Choose(role values.Contract, module string) error {
	if !staging.Supplies(module, role) {
		return values.Invalid
	}

	staging.Choices[role] = module

	return nil
}

func (staging *Staging) Supplies(module string, role values.Contract) bool {
	stage, staged := staging.Staged[module]

	return staged && slices.Contains(stage.Manifest.Exports, role)
}

func (staging *Staging) candidate(role values.Contract) (string, error) {
	if chosen, found := staging.Choices[role]; found {
		return chosen, nil
	}

	var matching []string

	for id, stage := range ordered(staging.Staged) {
		if slices.Contains(stage.Manifest.Exports, role) {
			matching = append(matching, id)
		}
	}

	return only(matching)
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

func (staging *Staging) roles(module string, manifest Manifest) []string {
	var held []string

	for _, exported := range manifest.Exports {
		if staging.bound(module, exported.Service) {
			held = append(held, exported.Service)
		}
	}

	return held
}

func (staging *Staging) bound(module, role string) bool {
	for _, release := range staging.Catalog {
		if release.Contract.Service != role {
			continue
		}

		if chosen, err := staging.candidate(release.Contract); err == nil && chosen == module {
			return true
		}
	}

	return false
}

func (staging *Staging) Offered(service string) (values.Contract, error) {
	return only(staging.exporting(service))
}

func (staging *Staging) exporting(service string) []values.Contract {
	var found []values.Contract

	for _, stage := range ordered(staging.Staged) {
		for _, exported := range stage.Manifest.Exports {
			if exported.Service == service && !slices.Contains(found, exported) {
				found = append(found, exported)
			}
		}
	}

	return found
}
