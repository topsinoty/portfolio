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
	Seeds    []string `toml:"seeds" validate:"unique"`
	Roles    []string `toml:"roles"`
	Choices  []struct {
		Role     string `toml:"role"`
		Artifact string `toml:"artifact"`
	} `toml:"choices" validate:"unique=Role"`
}

type Derived struct {
	Roles   []values.Contract
	Choices []Choice
	Policy  []byte
}

func (written writtenPlan) load(seeds [][]byte, loading *loader.Loader) ([]string, values.Failure) {
	var modules []string

	if len(seeds) != len(written.Seeds) {
		return modules, values.Rejected(values.Invalid)
	}

	for index, seed := range seeds {
		module, failure := loading.Load(seed)

		if failure.Failed {
			return modules, failure
		}

		if loading.Staged[module].Manifest.Name != written.Seeds[index] {
			return modules, values.Rejected(values.Invalid)
		}

		modules = append(modules, module)
	}

	return modules, values.Failure{}
}

func (written writtenPlan) choose(modules []string, loading *loader.Loader) ([]Choice, values.Failure) {
	var choices []Choice

	for _, chosen := range written.Choices {
		role, failure := loading.Offered(chosen.Role)

		if failure.Failed {
			return choices, failure
		}

		seed := slices.Index(written.Seeds, chosen.Artifact)

		if seed < 0 {
			return choices, values.Rejected(values.Invalid)
		}

		if failure := loading.Choose(role, modules[seed]); failure.Failed {
			return choices, failure
		}

		choices = append(choices, Choice{Role: role, Artifact: modules[seed]})
	}

	return choices, values.Failure{}
}

func (written writtenPlan) resolve(loading *loader.Loader) ([]values.Contract, values.Failure) {
	var roles []values.Contract

	for _, service := range written.Roles {
		role, failure := loading.Offered(service)

		if failure.Failed {
			return roles, failure
		}

		roles = append(roles, role)
	}

	_, failure := loading.Offered(written.Terminal)

	return roles, failure
}

func Derive(source []byte, seeds [][]byte, given Settings) (Derived, values.Failure) {
	written, failure := input.TOML[writtenPlan](source, values.Invalid)

	if failure.Failed {
		return Derived{}, failure
	}

	declared, loading, failure := open(given)

	if failure.Failed {
		return Derived{}, failure
	}

	if written.Profile != declared.ID {
		return Derived{}, values.Rejected(values.Unsupported)
	}

	modules, failure := written.load(seeds, loading)

	if failure.Failed {
		return Derived{}, failure
	}

	choices, failure := written.choose(modules, loading)

	if failure.Failed {
		return Derived{}, failure
	}

	roles, failure := written.resolve(loading)

	if failure.Failed {
		return Derived{}, failure
	}

	approved, facilities := loading.Derive(modules)
	decided := policy{ID: written.Policy, Approve: approved, Facilities: facilities}
	text, malformed := json.MarshalIndent(decided, "", "  ")

	if malformed != nil {
		return Derived{}, values.Rejected(values.Invalid)
	}

	return Derived{Roles: roles, Choices: choices, Policy: append(text, '\n')}, values.Failure{}
}
