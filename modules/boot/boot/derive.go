package boot

import (
	"encoding/json"
	"slices"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/boot/loader"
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

type Derived struct {
	Roles   []values.Contract
	Choices []Choice
	Policy  []byte
}

func parsePlan(source []byte) (writtenPlan, values.Failure) {
	var written writtenPlan

	meta, malformed := toml.Decode(string(source), &written)
	named := written.Kernel != "" && written.Profile != "" && written.Policy != "" && written.Terminal != ""

	if malformed != nil || len(meta.Undecoded()) > 0 || !named {
		return written, values.Rejected(values.Invalid)
	}

	return written, values.Failure{}
}

func Derive(source []byte, seeds [][]byte, given Settings) (Derived, values.Failure) {
	var found Derived

	written, failure := parsePlan(source)

	if failure.Failed {
		return found, failure
	}

	declared, failure := parseProfile(given.Profile)

	if failure.Failed {
		return found, failure
	}

	catalog, failure := parseCatalog(given.Catalog, given.Bundles)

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
		_, twice := loading.Choices[role]

		if twice || !known || !slices.Contains(loading.Staged[module].Manifest.Exports, role) {
			return found, values.Rejected(values.Invalid)
		}

		loading.Choices[role] = module
		found.Choices = append(found.Choices, Choice{Role: role, Artifact: module})
	}

	for _, service := range append(written.Roles, written.Terminal) {
		role, failure := loading.Offered(service)

		if failure.Failed {
			return found, failure
		}

		found.Roles = append(found.Roles, role)
	}

	found.Roles = found.Roles[:len(written.Roles)]
	approved, facilities := loading.Derive(modules)

	text, malformed := json.MarshalIndent(
		policyEntry{
			ID:         written.Policy,
			Approve:    &approved,
			Facilities: &facilities,
		},
		"",
		"  ",
	)

	if malformed != nil {
		return found, values.Rejected(values.Invalid)
	}

	found.Policy = append(text, '\n')

	return found, values.Failure{}
}
