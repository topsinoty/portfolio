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
	Facilities  []Facility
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
		Choices:     map[values.Contract]string{},
		MaxArtifact: maxArtifact,
		Staged:      map[string]*Stage{},
		Instances:   map[string]*Instance{},
		Invocations: map[string]string{},
	}
}

func (loader *Loader) release(contract values.Contract) (Release, error) {
	for _, release := range loader.Catalog {
		if release.Contract == contract {
			return release, nil
		}
	}

	return Release{}, values.Invalid
}

func (loader *Loader) Releases() []values.Contract {
	trusted := []values.Contract{}

	for _, release := range loader.Catalog {
		trusted = append(trusted, release.Contract)
	}

	return trusted
}

func (loader *Loader) Bundle(contract values.Contract) ([]byte, error) {
	release, err := loader.release(contract)

	if err != nil {
		return []byte{}, values.Missing
	}

	return release.Bundle, nil
}

func (loader *Loader) interfaces(contracts []values.Contract) (map[string]bool, error) {
	names := map[string]bool{}

	for _, contract := range contracts {
		release, err := loader.release(contract)

		if err != nil {
			return names, err
		}

		names[release.Interface] = true
	}

	return names, nil
}

func (loader *Loader) Inspect(artifact []byte) (string, Manifest, []byte, error) {
	parts, err := split(artifact, loader.MaxArtifact)

	if err != nil {
		return "", Manifest{}, parts.image, err
	}

	manifest, err := parse(parts.manifest)

	if err != nil {
		return "", manifest, parts.image, err
	}

	if manifest.Profile != loader.Profile {
		return "", manifest, parts.image, values.Unsupported
	}

	if manifest.ImagePin != values.Pin(parts.image) || !loader.bundled(manifest, parts.bundles) {
		return "", manifest, parts.image, values.Invalid
	}

	imports := map[string]bool{}

	for _, found := range manifest.Imports {
		release, err := loader.release(found.Contract)

		if err != nil || release.Interface != found.Alias {
			return "", manifest, parts.image, values.Invalid
		}

		imports[release.Interface] = true
	}

	exports, err := loader.interfaces(manifest.Exports)

	if err != nil || !maps.Equal(imports, parts.imports) || !maps.Equal(exports, parts.exports) {
		return "", manifest, parts.image, values.Invalid
	}

	return values.Pin(parts.manifest), manifest, parts.image, nil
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
		carried[values.Pin(bundle)] = true
	}

	return len(bundles) == len(referenced) && maps.Equal(carried, pins)
}

func (loader *Loader) Load(artifact []byte) (string, error) {
	module, manifest, image, err := loader.Inspect(artifact)

	if err != nil {
		return "", err
	}

	if _, staged := loader.Staged[module]; !staged {
		loader.Staged[module] = &Stage{Manifest: manifest, Image: image}
	}

	return module, nil
}

func (loader *Loader) Unload(module string) error {
	if _, staged := loader.Staged[module]; !staged {
		return values.Missing
	}

	for _, instance := range loader.Instances {
		if instance.Module == module {
			return values.Busy
		}
	}

	delete(loader.Staged, module)

	return nil
}

func (loader *Loader) Locate(instance string) (string, error) {
	found, known := loader.Instances[instance]

	if !known {
		return "", values.Missing
	}

	return found.Process, nil
}

func (loader *Loader) fresh() string {
	loader.next++

	return loader.Epoch + ":instance:" + strconv.FormatUint(loader.next, 10)
}
