package loader

import (
	"bytes"
	"unicode/utf8"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/bootloader/kernel"
)

type Import struct {
	Alias    string
	Contract kernel.Contract
	Optional bool
}

type Manifest struct {
	Name     string
	Version  string
	Profile  string
	ImagePin string
	Imports  []Import
	Exports  []kernel.Contract
	Needs    []kernel.Need
	Limits   kernel.Limits
}

func (manifest Manifest) contracts() []kernel.Contract {
	var all []kernel.Contract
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
	Limits   struct {
		MemoryBytes      uint64 `toml:"memory-bytes"`
		Threads          int    `toml:"threads"`
		OutstandingCalls int    `toml:"outstanding-calls"`
	} `toml:"limits"`
}

func (entry contractEntry) contract() kernel.Contract {
	return kernel.Contract{Service: entry.Service, Version: entry.Version, Pin: entry.Pin}
}

func (entry contractEntry) whole() bool {
	return entry.Service != "" && entry.Version != "" && entry.Pin != ""
}

func parse(source []byte) (Manifest, kernel.Failure) {
	var entry manifestEntry
	meta, failure := toml.NewDecoder(bytes.NewReader(source)).Decode(&entry)
	if !utf8.Valid(source) || failure != nil || len(meta.Undecoded()) > 0 || entry.Imports == nil || entry.Exports == nil || entry.Needs == nil {
		return Manifest{}, kernel.Rejected(kernel.Invalid)
	}
	limits := kernel.Limits{MemoryBytes: entry.Limits.MemoryBytes, Threads: entry.Limits.Threads, OutstandingCalls: entry.Limits.OutstandingCalls}
	manifest := Manifest{Name: entry.Name, Version: entry.Version, Profile: entry.Profile, ImagePin: entry.ImagePin, Limits: limits}
	whole := manifest.Name != "" && manifest.Version != "" && manifest.Profile != "" && manifest.ImagePin != "" &&
		limits.MemoryBytes > 0 && limits.Threads > 0 && limits.OutstandingCalls > 0
	aliases := map[string]bool{}
	for _, found := range *entry.Imports {
		whole = whole && found.Alias != "" && found.Optional != nil && found.Contract.whole() && !aliases[found.Alias]
		aliases[found.Alias] = true
		if found.Optional != nil {
			manifest.Imports = append(manifest.Imports, Import{Alias: found.Alias, Contract: found.Contract.contract(), Optional: *found.Optional})
		}
	}
	exported := map[[2]string]bool{}
	for _, found := range *entry.Exports {
		key := [2]string{found.Service, found.Version}
		whole = whole && found.whole() && !exported[key]
		exported[key] = true
		manifest.Exports = append(manifest.Exports, found.contract())
	}
	needed := map[kernel.Need]bool{}
	for _, found := range *entry.Needs {
		need := kernel.Need{Target: found.Target, Action: found.Action}
		whole = whole && need.Target != "" && need.Action != "" && !needed[need]
		needed[need] = true
		manifest.Needs = append(manifest.Needs, need)
	}
	if !whole {
		return manifest, kernel.Rejected(kernel.Invalid)
	}
	return manifest, kernel.Failure{}
}
