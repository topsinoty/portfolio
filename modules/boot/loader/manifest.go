package loader

import (
	"maps"
	"slices"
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

func parse(source []byte) (Manifest, error) {
	manifest, err := input.TOML[Manifest](source, values.Invalid)

	if err != nil || !utf8.Valid(source) || manifest.exportsTwice() {
		return Manifest{}, values.Invalid
	}

	return manifest, nil
}

func (manifest Manifest) exportsTwice() bool {
	exported := map[values.Contract]bool{}

	for _, found := range manifest.Exports {
		found.Pin = ""
		exported[found] = true
	}

	return len(exported) != len(manifest.Exports)
}

func (manifest Manifest) exportsService(service string) bool {
	return slices.ContainsFunc(manifest.Exports, func(exported values.Contract) bool {
		return exported.Service == service
	})
}

func (manifest Manifest) pins(bundles [][]byte) bool {
	pinned := map[values.Contract]bool{}

	for _, wanted := range manifest.Imports {
		pinned[wanted.Contract] = true
	}

	for _, exported := range manifest.Exports {
		pinned[exported] = true
	}

	expected := map[string]bool{}

	for contract := range pinned {
		expected[contract.Pin] = true
	}

	carried := map[string]bool{}

	for _, bundle := range bundles {
		carried[values.Pin(bundle)] = true
	}

	return len(bundles) == len(pinned) && maps.Equal(carried, expected)
}
