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

func (written writtenPlan) load(seeds [][]byte, staging *loader.Staging) ([]string, error) {
	var modules []string

	if len(seeds) != len(written.Seeds) {
		return modules, values.Invalid
	}

	for index, seed := range seeds {
		module, err := staging.Load(seed)

		if err != nil {
			return modules, err
		}

		if staging.Staged[module].Manifest.Name != written.Seeds[index] {
			return modules, values.Invalid
		}

		modules = append(modules, module)
	}

	return modules, nil
}

func (written writtenPlan) choose(modules []string, staging *loader.Staging) ([]Choice, error) {
	var choices []Choice

	for _, chosen := range written.Choices {
		role, err := staging.Offered(chosen.Role)

		if err != nil {
			return choices, err
		}

		seed := slices.Index(written.Seeds, chosen.Artifact)

		if seed < 0 {
			return choices, values.Invalid
		}

		if err := staging.Choose(role, modules[seed]); err != nil {
			return choices, err
		}

		choices = append(choices, Choice{Role: role, Artifact: modules[seed]})
	}

	return choices, nil
}

func (written writtenPlan) resolve(staging *loader.Staging) ([]values.Contract, error) {
	var roles []values.Contract

	for _, service := range written.Roles {
		role, err := staging.Offered(service)

		if err != nil {
			return roles, err
		}

		roles = append(roles, role)
	}

	_, err := staging.Offered(written.Terminal)

	return roles, err
}

func Derive(source []byte, seeds [][]byte, given Settings) (Derived, error) {
	written, err := input.TOML[writtenPlan](source, values.Invalid)

	if err != nil {
		return Derived{}, err
	}

	declared, staging, err := open(given)

	if err != nil {
		return Derived{}, err
	}

	if written.Profile != declared.ID {
		return Derived{}, values.Unsupported
	}

	modules, err := written.load(seeds, staging)

	if err != nil {
		return Derived{}, err
	}

	choices, err := written.choose(modules, staging)

	if err != nil {
		return Derived{}, err
	}

	roles, err := written.resolve(staging)

	if err != nil {
		return Derived{}, err
	}

	approved, facilities := staging.Derive(modules)
	decided := policy{ID: written.Policy, Approve: approved, Facilities: facilities}
	text, _ := json.MarshalIndent(decided, "", "  ")

	return Derived{Roles: roles, Choices: choices, Policy: append(text, '\n')}, nil
}
