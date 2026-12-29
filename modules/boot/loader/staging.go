package loader

import (
	"maps"

	"github.com/topsinoty/topsi-lib/go/values"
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

	imports := map[string]bool{}

	for _, wanted := range manifest.Imports {
		release, err := staging.release(wanted.Contract)

		if err != nil || release.Interface != wanted.Alias {
			return Stage{}, values.Invalid
		}

		imports[release.Interface] = true
	}

	exports := map[string]bool{}

	for _, exported := range manifest.Exports {
		release, err := staging.release(exported)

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

func (staging *Staging) release(contract values.Contract) (Release, error) {
	for _, release := range staging.catalog {
		if release.Contract == contract {
			return release, nil
		}
	}

	return Release{}, values.Missing
}

func (staging *Staging) releases() []values.Contract {
	trusted := []values.Contract{}

	for _, release := range staging.catalog {
		trusted = append(trusted, release.Contract)
	}

	return trusted
}
