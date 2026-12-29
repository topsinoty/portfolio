package loader

import (
	"slices"
	"unicode/utf8"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/contracts/values"
)

type Import struct {
	Alias    string
	Contract values.Contract
	Optional bool
}

type Manifest struct {
	Name     string
	Version  string
	Profile  string
	ImagePin string
	Imports  []Import
	Exports  []values.Contract
	Needs    []values.Need
	Limits   values.Limits
}

func (manifest Manifest) contracts() []values.Contract {
	var all []values.Contract

	for _, found := range manifest.Imports {
		all = append(all, found.Contract)
	}

	return append(all, manifest.Exports...)
}

type contractEntry struct {
	Service string `toml:"service"`
	Version string `toml:"version"`
	Pin     string `toml:"pin"`
}

type importEntry struct {
	Alias    string        `toml:"alias"`
	Contract contractEntry `toml:"contract"`
	Optional *bool         `toml:"optional"`
}

type needEntry struct {
	Target string `toml:"target"`
	Action string `toml:"action"`
}

type manifestEntry struct {
	Name     string           `toml:"name"`
	Version  string           `toml:"version"`
	Profile  string           `toml:"profile"`
	ImagePin string           `toml:"image-pin"`
	Imports  *[]importEntry   `toml:"imports"`
	Exports  *[]contractEntry `toml:"exports"`
	Needs    *[]needEntry     `toml:"needs"`

	Limits struct {
		MemoryBytes      uint64 `toml:"memory-bytes"`
		Threads          int    `toml:"threads"`
		OutstandingCalls int    `toml:"outstanding-calls"`
	} `toml:"limits"`
}

func (entry contractEntry) contract() values.Contract {
	return values.Contract{
		Service: entry.Service,
		Version: entry.Version,
		Pin:     entry.Pin,
	}
}

func (entry contractEntry) whole() bool {
	return entry.Service != "" && entry.Version != "" && entry.Pin != ""
}

func (entry importEntry) whole() bool {
	return entry.Alias != "" && entry.Optional != nil && entry.Contract.whole()
}

func (entry manifestEntry) whole() bool {
	named := entry.Name != "" && entry.Version != "" && entry.Profile != "" && entry.ImagePin != ""
	listed := entry.Imports != nil && entry.Exports != nil && entry.Needs != nil
	limited := entry.Limits.MemoryBytes > 0 && entry.Limits.Threads > 0 && entry.Limits.OutstandingCalls > 0

	return named && listed && limited
}

func (entry manifestEntry) imports() ([]Import, bool) {
	var imports []Import

	aliases := map[string]bool{}

	for _, found := range *entry.Imports {
		if !found.whole() || aliases[found.Alias] {
			return imports, false
		}

		aliases[found.Alias] = true
		imports = append(imports, Import{
			Alias:    found.Alias,
			Contract: found.Contract.contract(),
			Optional: *found.Optional,
		})
	}

	return imports, true
}

func (entry manifestEntry) exports() ([]values.Contract, bool) {
	type release struct {
		service string
		version string
	}

	var exports []values.Contract

	exported := map[release]bool{}

	for _, found := range *entry.Exports {
		key := release{service: found.Service, version: found.Version}

		if !found.whole() || exported[key] {
			return exports, false
		}

		exported[key] = true
		exports = append(exports, found.contract())
	}

	return exports, true
}

func (entry manifestEntry) needs() ([]values.Need, bool) {
	var needs []values.Need

	for _, found := range *entry.Needs {
		need := values.Need{Target: found.Target, Action: found.Action}

		if need.Target == "" || need.Action == "" || slices.Contains(needs, need) {
			return needs, false
		}

		needs = append(needs, need)
	}

	return needs, true
}

func parse(source []byte) (Manifest, values.Failure) {
	var entry manifestEntry

	invalid := values.Rejected(values.Invalid)
	meta, malformed := toml.Decode(string(source), &entry)

	if !utf8.Valid(source) || malformed != nil || len(meta.Undecoded()) > 0 || !entry.whole() {
		return Manifest{}, invalid
	}

	imports, importsWhole := entry.imports()
	exports, exportsWhole := entry.exports()
	needs, needsWhole := entry.needs()

	if !importsWhole || !exportsWhole || !needsWhole {
		return Manifest{}, invalid
	}

	return Manifest{
		Name:     entry.Name,
		Version:  entry.Version,
		Profile:  entry.Profile,
		ImagePin: entry.ImagePin,
		Imports:  imports,
		Exports:  exports,
		Needs:    needs,
		Limits: values.Limits{
			MemoryBytes:      entry.Limits.MemoryBytes,
			Threads:          entry.Limits.Threads,
			OutstandingCalls: entry.Limits.OutstandingCalls,
		},
	}, values.Failure{}
}
