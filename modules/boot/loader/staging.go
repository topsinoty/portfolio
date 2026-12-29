package loader

import (
	"cmp"
	"iter"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Release struct {
	Contract  values.Contract
	Interface string `validate:"required"`
	Bundle    []byte
}

type Stage struct {
	Module   string
	Manifest Manifest
	Image    []byte
}

type Staging struct {
	Profile     string
	Catalog     []Release
	MaxArtifact int
	Staged      map[string]*Stage
	Choices     map[values.Contract]string
}

func NewStaging(profile string, catalog []Release, maxArtifact int) *Staging {
	return &Staging{
		Profile:     profile,
		Catalog:     catalog,
		MaxArtifact: maxArtifact,
		Staged:      map[string]*Stage{},
		Choices:     map[values.Contract]string{},
	}
}

func set[T comparable](items []T) map[T]bool {
	found := map[T]bool{}

	for _, item := range items {
		found[item] = true
	}

	return found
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

func (staging *Staging) Load(artifact []byte) (string, error) {
	stage, err := staging.Inspect(artifact)

	if err != nil {
		return "", err
	}

	if _, staged := staging.Staged[stage.Module]; !staged {
		staging.Staged[stage.Module] = &stage
	}

	return stage.Module, nil
}

func (staging *Staging) Inspect(artifact []byte) (Stage, error) {
	parts, err := split(artifact, staging.MaxArtifact)

	if err != nil {
		return Stage{}, err
	}

	manifest, err := parse(parts.manifest)

	if err != nil {
		return Stage{}, err
	}

	if manifest.Profile != staging.Profile {
		return Stage{}, values.Unsupported
	}

	if manifest.ImagePin != values.Pin(parts.image) || !staging.bundled(manifest, parts.bundles) {
		return Stage{}, values.Invalid
	}

	imports := map[string]bool{}

	for _, found := range manifest.Imports {
		release, err := staging.release(found.Contract)

		if err != nil || release.Interface != found.Alias {
			return Stage{}, values.Invalid
		}

		imports[release.Interface] = true
	}

	exports, err := staging.interfaces(manifest.Exports)

	if err != nil || !maps.Equal(imports, parts.imports) || !maps.Equal(exports, parts.exports) {
		return Stage{}, values.Invalid
	}

	return Stage{
		Module:   values.Pin(parts.manifest),
		Manifest: manifest,
		Image:    parts.image,
	}, nil
}

func (staging *Staging) bundled(manifest Manifest, bundles [][]byte) bool {
	referenced := set(manifest.contracts())
	pins := map[string]bool{}
	carried := map[string]bool{}

	for contract := range referenced {
		pins[contract.Pin] = true
	}

	for _, bundle := range bundles {
		carried[values.Pin(bundle)] = true
	}

	return len(bundles) == len(referenced) && maps.Equal(carried, pins)
}

func (staging *Staging) interfaces(contracts []values.Contract) (map[string]bool, error) {
	names := map[string]bool{}

	for _, contract := range contracts {
		release, err := staging.release(contract)

		if err != nil {
			return names, err
		}

		names[release.Interface] = true
	}

	return names, nil
}

func (staging *Staging) release(contract values.Contract) (Release, error) {
	for _, release := range staging.Catalog {
		if release.Contract == contract {
			return release, nil
		}
	}

	return Release{}, values.Invalid
}

func (staging *Staging) Releases() []values.Contract {
	trusted := []values.Contract{}

	for _, release := range staging.Catalog {
		trusted = append(trusted, release.Contract)
	}

	return trusted
}

func (staging *Staging) Bundle(contract values.Contract) ([]byte, error) {
	release, err := staging.release(contract)

	if err != nil {
		return []byte{}, values.Missing
	}

	return release.Bundle, nil
}
