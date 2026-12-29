package loader

import (
	"unicode/utf8"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type Import struct {
	Alias    string          `json:"alias" toml:"alias" validate:"required"`
	Contract values.Contract `json:"contract" toml:"contract"`
	Optional *bool           `json:"optional" toml:"optional" validate:"required"`
}

type Manifest struct {
	Name     string            `json:"name" toml:"name" validate:"required"`
	Version  string            `json:"version" toml:"version" validate:"required"`
	Profile  string            `json:"profile" toml:"profile" validate:"required"`
	ImagePin string            `json:"imagePin" toml:"image-pin" validate:"required"`
	Imports  []Import          `json:"imports" toml:"imports" validate:"required,unique=Alias,dive"`
	Exports  []values.Contract `json:"exports" toml:"exports" validate:"required,dive"`
	Needs    []values.Need     `json:"needs" toml:"needs" validate:"required,unique,dive"`
	Limits   values.Limits     `json:"limits" toml:"limits"`
}

func (manifest Manifest) contracts() []values.Contract {
	var all []values.Contract

	for _, found := range manifest.Imports {
		all = append(all, found.Contract)
	}

	return append(all, manifest.Exports...)
}

func (manifest Manifest) exportsTwice() bool {
	exported := map[values.Contract]bool{}

	for _, found := range manifest.Exports {
		found.Pin = ""
		exported[found] = true
	}

	return len(exported) != len(manifest.Exports)
}

func parse(source []byte) (Manifest, values.Failure) {
	manifest, failure := input.TOML[Manifest](source, values.Invalid)

	if failure.Failed || !utf8.Valid(source) || manifest.exportsTwice() {
		return Manifest{}, values.Rejected(values.Invalid)
	}

	return manifest, values.Failure{}
}
