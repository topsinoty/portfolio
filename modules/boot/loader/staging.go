package loader

import (
	"maps"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

type Stage struct {
	Module   string
	Manifest Manifest
	Image    []byte

	introduced []Release
	origin     origin
}

type origin uint8

const (
	seeded origin = iota
	added
	approved
)

type Staging struct {
	profile     string
	catalog     []Release
	maxArtifact int
	staged      map[string]Stage
	choices     choices
}

func NewStaging(profile string, catalog []Release, maxArtifact int) *Staging {
	return &Staging{
		profile:     profile,
		catalog:     catalog,
		maxArtifact: maxArtifact,
		staged:      map[string]Stage{},
		choices:     choices{},
	}
}

func (staging *Staging) Load(artifact []byte) (Stage, error) {
	stage, err := staging.verify(artifact)

	if err != nil {
		return Stage{}, err
	}

	staging.staged[stage.Module] = stage

	return stage, nil
}

func (staging *Staging) add(artifact []byte) (Stage, error) {
	stage, err := staging.verify(artifact)

	if err != nil {
		return Stage{}, err
	}

	if staged, err := staging.find(stage.Module); err == nil {
		return staged, nil
	}

	if staging.nameTaken(stage.Manifest.Name, "") {
		return Stage{}, values.Conflict
	}

	return staging.keep(stage), nil
}

func (staging *Staging) addSuccessor(artifact []byte, replaced string) (stage Stage, isNew bool, err error) {
	stage, err = staging.verify(artifact)

	if err != nil {
		return Stage{}, false, err
	}

	if staged, err := staging.find(stage.Module); err == nil {
		return staged, false, nil
	}

	if staging.nameTaken(stage.Manifest.Name, replaced) {
		return Stage{}, false, values.Conflict
	}

	return staging.keep(stage), true, nil
}

func (staging *Staging) keep(stage Stage) Stage {
	stage.origin = added
	staging.staged[stage.Module] = stage

	return stage
}

func (staging *Staging) nameTaken(name, except string) bool {
	for module, staged := range staging.staged {
		if staged.Manifest.Name == name && module != except {
			return true
		}
	}

	return false
}

func (staging *Staging) approve(module string) error {
	stage, err := staging.find(module)

	if err != nil || stage.origin == seeded {
		return err
	}

	stage.origin = approved
	staging.staged[module] = stage

	return nil
}

func (staging *Staging) verify(artifact []byte) (Stage, error) {
	parts, err := split(artifact, staging.maxArtifact)

	if err != nil {
		return Stage{}, err
	}

	manifest, err := parse(parts.manifest)

	if err != nil {
		return Stage{}, err
	}

	if manifest.Profile != staging.profile {
		return Stage{}, values.Unsupported
	}

	if manifest.ImagePin != values.Pin(parts.image) || !manifest.pins(parts.bundles) {
		return Stage{}, values.Invalid
	}

	introduced, err := staging.introducedBy(manifest, parts.bundles)

	if err != nil {
		return Stage{}, err
	}

	releases := slices.Concat(staging.catalog, introduced)
	imports := map[string]bool{}

	for _, wanted := range manifest.Imports {
		release, err := releaseOf(releases, wanted.Contract)

		if err != nil || release.Interface != wanted.Alias {
			return Stage{}, values.Invalid
		}

		imports[release.Interface] = true
	}

	exports := map[string]bool{}

	for _, exported := range manifest.Exports {
		release, err := releaseOf(releases, exported)

		if err != nil {
			return Stage{}, values.Invalid
		}

		exports[release.Interface] = true
	}

	if !maps.Equal(imports, parts.imports) || !maps.Equal(exports, parts.exports) {
		return Stage{}, values.Invalid
	}

	return Stage{
		Module:   values.Pin(parts.manifest),
		Manifest: manifest,
		Image:    parts.image,

		introduced: introduced,
	}, nil
}

func (staging *Staging) find(module string) (Stage, error) {
	stage, staged := staging.staged[module]

	if !staged {
		return Stage{}, values.Missing
	}

	return stage, nil
}

func (staging *Staging) remove(module string) {
	delete(staging.staged, module)
}

func (staging *Staging) withdraw(module string, owned bool) {
	if owned {
		staging.remove(module)
	}
}
