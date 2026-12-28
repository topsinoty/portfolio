package loader

import (
	"maps"
	"strconv"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/libauthpol"
)

type Release struct {
	Contract  kernel.Contract
	Interface string
	Bundle    []byte
}

type Stage struct {
	Manifest Manifest
	Image    []byte
}

type Facility struct {
	Service string
	Role    string
}

type Loader struct {
	Profile     string
	Catalog     []Release
	Approved    libauthpol.Policy
	Facilities  map[Facility]bool
	Choices     map[kernel.Contract]string
	MaxArtifact int
	Staged      map[string]*Stage
	Instances   map[string]*Instance
	Replacing   []Replacement
	Retired     map[string]bool
	Invocations map[string]string
	next        uint64
}

func New(profile string, catalog []Release, maxArtifact int) *Loader {
	return &Loader{
		Profile:     profile,
		Catalog:     catalog,
		Approved:    libauthpol.Policy{},
		Facilities:  map[Facility]bool{},
		Choices:     map[kernel.Contract]string{},
		MaxArtifact: maxArtifact,
		Staged:      map[string]*Stage{},
		Instances:   map[string]*Instance{},
		Retired:     map[string]bool{},
		Invocations: map[string]string{},
	}
}

func (loader *Loader) release(contract kernel.Contract) (Release, kernel.Failure) {
	for _, release := range loader.Catalog {
		if release.Contract == contract {
			return release, kernel.Failure{}
		}
	}
	return Release{}, kernel.Rejected(kernel.Invalid)
}

func (loader *Loader) Releases() []kernel.Contract {
	var trusted []kernel.Contract
	for _, release := range loader.Catalog {
		trusted = append(trusted, release.Contract)
	}
	return trusted
}

func (loader *Loader) Bundle(contract kernel.Contract) ([]byte, kernel.Failure) {
	release, failure := loader.release(contract)
	if failure.Failed {
		return []byte{}, kernel.Rejected(kernel.Missing)
	}
	return release.Bundle, kernel.Failure{}
}

func (loader *Loader) interfaces(contracts []kernel.Contract) (map[string]bool, kernel.Failure) {
	names := map[string]bool{}
	for _, contract := range contracts {
		release, failure := loader.release(contract)
		if failure.Failed {
			return names, failure
		}
		names[release.Interface] = true
	}
	return names, kernel.Failure{}
}

func (loader *Loader) Inspect(artifact []byte) (string, Manifest, []byte, kernel.Failure) {
	parts, failure := split(artifact, loader.MaxArtifact)
	if failure.Failed {
		return "", Manifest{}, parts.image, failure
	}
	manifest, failure := parse(parts.manifest)
	if failure.Failed {
		return "", manifest, parts.image, failure
	}
	if manifest.Profile != loader.Profile {
		return "", manifest, parts.image, kernel.Rejected(kernel.Unsupported)
	}
	if manifest.ImagePin != Pin(parts.image) || !loader.bundled(manifest, parts.bundles) {
		return "", manifest, parts.image, kernel.Rejected(kernel.Invalid)
	}
	imports := map[string]bool{}
	for _, found := range manifest.Imports {
		release, failure := loader.release(found.Contract)
		if failure.Failed || release.Interface != found.Alias {
			return "", manifest, parts.image, kernel.Rejected(kernel.Invalid)
		}
		imports[release.Interface] = true
	}
	exports, failure := loader.interfaces(manifest.Exports)
	if failure.Failed || !maps.Equal(imports, parts.imports) || !maps.Equal(exports, parts.exports) {
		return "", manifest, parts.image, kernel.Rejected(kernel.Invalid)
	}
	return Pin(parts.manifest), manifest, parts.image, kernel.Failure{}
}

func (loader *Loader) bundled(manifest Manifest, bundles [][]byte) bool {
	referenced := map[kernel.Contract]bool{}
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

func (loader *Loader) Load(artifact []byte) (string, kernel.Failure) {
	module, manifest, image, failure := loader.Inspect(artifact)
	if failure.Failed {
		return "", failure
	}
	if _, staged := loader.Staged[module]; !staged {
		loader.Staged[module] = &Stage{Manifest: manifest, Image: image}
	}
	return module, kernel.Failure{}
}

func (loader *Loader) Unload(module string) kernel.Failure {
	if _, staged := loader.Staged[module]; !staged {
		return kernel.Rejected(kernel.Missing)
	}
	for _, instance := range loader.Instances {
		if instance.Module == module {
			return kernel.Rejected(kernel.Busy)
		}
	}
	delete(loader.Staged, module)
	return kernel.Failure{}
}

func (loader *Loader) Locate(instance string) (string, kernel.Failure) {
	found, known := loader.Instances[instance]
	if !known {
		return "", kernel.Rejected(kernel.Missing)
	}
	return found.Process, kernel.Failure{}
}

func (loader *Loader) fresh(epoch string) string {
	loader.next++
	return epoch + ":instance:" + strconv.FormatUint(loader.next, 10)
}
