package main

import (
	"encoding/json"
	"slices"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/bootloader/loader"
	"topsinoty.com/modules/contracts/values"
)

type writtenPlan struct {
	Kernel   string   `toml:"kernel"`
	Profile  string   `toml:"profile"`
	Policy   string   `toml:"policy"`
	Terminal string   `toml:"terminal"`
	Seeds    []string `toml:"seeds"`
	Roles    []string `toml:"roles"`
	Choices  []struct {
		Role     string `toml:"role"`
		Artifact string `toml:"artifact"`
	} `toml:"choices"`
}

type derived struct {
	roles   []values.Contract
	choices []choice
	policy  []byte
}

func parsePlan(source []byte) (writtenPlan, values.Failure) {
	var written writtenPlan
	meta, malformed := toml.Decode(string(source), &written)
	if malformed != nil || len(meta.Undecoded()) > 0 || written.Kernel == "" || written.Profile == "" || written.Policy == "" || written.Terminal == "" {
		return written, values.Rejected(values.Invalid)
	}
	return written, values.Failure{}
}

func derive(source []byte, seeds [][]byte, given settings) (derived, values.Failure) {
	var found derived
	written, failure := parsePlan(source)
	if failure.Failed {
		return found, failure
	}
	declared, failure := parseProfile(given.profile)
	if failure.Failed {
		return found, failure
	}
	catalog, failure := parseCatalog(given.catalog, given.bundles)
	if failure.Failed {
		return found, failure
	}
	if written.Profile != declared.id {
		return found, values.Rejected(values.Unsupported)
	}
	if len(seeds) != len(written.Seeds) {
		return found, values.Rejected(values.Invalid)
	}
	loading := loader.New(declared.id, catalog, declared.maxArtifact)
	named := map[string]string{}
	var modules []string
	for index, seed := range seeds {
		module, failure := loading.Load(seed)
		if failure.Failed {
			return found, failure
		}
		name := written.Seeds[index]
		if _, twice := named[name]; twice || loading.Staged[module].Manifest.Name != name {
			return found, values.Rejected(values.Invalid)
		}
		named[name] = module
		modules = append(modules, module)
	}
	for _, chosen := range written.Choices {
		role, failure := loading.Offered(chosen.Role)
		if failure.Failed {
			return found, failure
		}
		module, known := named[chosen.Artifact]
		if _, twice := loading.Choices[role]; twice || !known || !slices.Contains(loading.Staged[module].Manifest.Exports, role) {
			return found, values.Rejected(values.Invalid)
		}
		loading.Choices[role] = module
		found.choices = append(found.choices, choice{role: role, artifact: module})
	}
	for _, service := range append(written.Roles, written.Terminal) {
		role, failure := loading.Offered(service)
		if failure.Failed {
			return found, failure
		}
		found.roles = append(found.roles, role)
	}
	found.roles = found.roles[:len(written.Roles)]
	approved, facilities := loading.Derive(modules)
	text, malformed := json.MarshalIndent(policyEntry{ID: written.Policy, Approve: &approved, Facilities: &facilities}, "", "  ")
	if malformed != nil {
		return found, values.Rejected(values.Invalid)
	}
	found.policy = append(text, '\n')
	return found, values.Failure{}
}
