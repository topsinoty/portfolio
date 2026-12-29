package boot

import (
	"encoding/json"
	"slices"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type writtenPlan struct {
	Kernel   string   `toml:"kernel" validate:"required"`
	Profile  string   `toml:"profile" validate:"required"`
	Policy   string   `toml:"policy" validate:"required"`
	Terminal string   `toml:"terminal" validate:"required"`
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

func Derive(source []byte, seeds [][]byte, given Settings) (Derived, values.Failure) {
	var found Derived

	written, failure := input.TOML[writtenPlan](source, values.Invalid)

	if failure.Failed {
		return found, failure
	}

	declared, failure := input.TOML[profile](given.Profile, values.Unsupported)

	if failure.Failed {
		return found, failure
	}

	catalog, failure := parseCatalog(given.Catalog, given.Bundles)

	if failure.Failed {
		return found, failure
	}

	if written.Profile != declared.ID {
		return found, values.Rejected(values.Unsupported)
	}

	if len(seeds) != len(written.Seeds) {
		return found, values.Rejected(values.Invalid)
	}

	loading := loader.New(declared.ID, catalog, declared.Artifact.MaxArtifactBytes)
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
		policy{
			ID:         written.Policy,
			Approve:    approved,
			Facilities: facilities,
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
