package loader

import (
	"maps"
	"strconv"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Release struct {
	Contract  values.Contract
	Interface string
	Bundle    []byte
}

type Stage struct {
	Manifest Manifest
	Image    []byte
}

type Facility struct {
	Service string `json:"service" validate:"required"`
	Role    string `json:"role" validate:"required"`
}

type Loader struct {
	Profile     string
	Epoch       string
	Ceiling     values.Limits
	Catalog     []Release
	Approved    libauthpol.Policy
	Facilities  map[Facility]bool
	Choices     map[values.Contract]string
	MaxArtifact int
	Staged      map[string]*Stage
	Instances   map[string]*Instance
	Replacing   []Replacement
	Invocations map[string]string
	Launches    []Launched
	next        uint64
}

func New(profile string, catalog []Release, maxArtifact int) *Loader {
	return &Loader{
		Profile:     profile,
		Catalog:     catalog,
		Approved:    libauthpol.Policy{},
		Facilities:  map[Facility]bool{},
		Choices:     map[values.Contract]string{},
		MaxArtifact: maxArtifact,
		Staged:      map[string]*Stage{},
		Instances:   map[string]*Instance{},
		Invocations: map[string]string{},
	}
}

func (loader *Loader) release(contract values.Contract) (Release, values.Failure) {
	for _, release := range loader.Catalog {
		if release.Contract == contract {
			return release, values.Failure{}
		}
	}

	return Release{}, values.Rejected(values.Invalid)
}

func (loader *Loader) Releases() []values.Contract {
	trusted := []values.Contract{}

	for _, release := range loader.Catalog {
		trusted = append(trusted, release.Contract)
	}

	return trusted
}

func (loader *Loader) Bundle(contract values.Contract) ([]byte, values.Failure) {
	release, failure := loader.release(contract)

	if failure.Failed {
		return []byte{}, values.Rejected(values.Missing)
	}

	return release.Bundle, values.Failure{}
}

func (loader *Loader) interfaces(contracts []values.Contract) (map[string]bool, values.Failure) {
	names := map[string]bool{}

	for _, contract := range contracts {
		release, failure := loader.release(contract)

		if failure.Failed {
			return names, failure
		}

		names[release.Interface] = true
	}

	return names, values.Failure{}
}

func (loader *Loader) Inspect(artifact []byte) (string, Manifest, []byte, values.Failure) {
	parts, failure := split(artifact, loader.MaxArtifact)

	if failure.Failed {
		return "", Manifest{}, parts.image, failure
	}

	manifest, failure := parse(parts.manifest)

	if failure.Failed {
		return "", manifest, parts.image, failure
	}

	if manifest.Profile != loader.Profile {
		return "", manifest, parts.image, values.Rejected(values.Unsupported)
	}

	if manifest.ImagePin != Pin(parts.image) || !loader.bundled(manifest, parts.bundles) {
		return "", manifest, parts.image, values.Rejected(values.Invalid)
	}

	imports := map[string]bool{}

	for _, found := range manifest.Imports {
		release, failure := loader.release(found.Contract)

		if failure.Failed || release.Interface != found.Alias {
			return "", manifest, parts.image, values.Rejected(values.Invalid)
		}

		imports[release.Interface] = true
	}

	exports, failure := loader.interfaces(manifest.Exports)

	if failure.Failed || !maps.Equal(imports, parts.imports) || !maps.Equal(exports, parts.exports) {
		return "", manifest, parts.image, values.Rejected(values.Invalid)
	}

	return Pin(parts.manifest), manifest, parts.image, values.Failure{}
}

func (loader *Loader) bundled(manifest Manifest, bundles [][]byte) bool {
	referenced := map[values.Contract]bool{}
	pins := map[string]bool{}

	for _, contract := range manifest.contracts() {
		referenced[contract] = true
		pins[contract.Pin] = true
	}

	carried := map[string]bool{}

	for _, bundle := range bundles {
		carried[Pin(bundle)] = true
	}

	return len(bundles) == len(referenced) && maps.Equal(carried, pins)
}

func (loader *Loader) Load(artifact []byte) (string, values.Failure) {
	module, manifest, image, failure := loader.Inspect(artifact)

	if failure.Failed {
		return "", failure
	}

	if _, staged := loader.Staged[module]; !staged {
		loader.Staged[module] = &Stage{Manifest: manifest, Image: image}
	}

	return module, values.Failure{}
}

func (loader *Loader) Unload(module string) values.Failure {
	if _, staged := loader.Staged[module]; !staged {
		return values.Rejected(values.Missing)
	}

	for _, instance := range loader.Instances {
		if instance.Module == module {
			return values.Rejected(values.Busy)
		}
	}

	delete(loader.Staged, module)

	return values.Failure{}
}

func (loader *Loader) Locate(instance string) (string, values.Failure) {
	found, known := loader.Instances[instance]

	if !known {
		return "", values.Rejected(values.Missing)
	}

	return found.Process, values.Failure{}
}

func (loader *Loader) fresh() string {
	loader.next++

	return loader.Epoch + ":instance:" + strconv.FormatUint(loader.next, 10)
}
