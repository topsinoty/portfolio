package core

import (
	"slices"

	"github.com/topsinoty/topsi-lib/go/input"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
)

type writtenPlan struct {
	Kernel  string   `toml:"kernel" validate:"required"`
	Profile string   `toml:"profile" validate:"required"`
	Policy  string   `toml:"policy" validate:"required"`
	Seeds   []string `toml:"seeds" validate:"unique"`
	Roles   []string `toml:"roles"`
	Choices []struct {
		Role     string `toml:"role"`
		Artifact string `toml:"artifact"`
	} `toml:"choices" validate:"unique=Role"`
}

type Derived struct {
	Roles   []values.Contract
	Choices []Choice
	Policy  Policy
}

func derive(source []byte, seeds [][]byte, settings Settings) (Derived, error) {
	written, err := input.TOML[writtenPlan](source, values.Invalid)

	if err != nil {
		return Derived{}, err
	}

	declared, staging, err := settings.read()

	if err != nil {
		return Derived{}, err
	}

	if written.Profile != declared.ID {
		return Derived{}, values.Unsupported
	}

	stages, err := written.stage(seeds, staging)

	if err != nil {
		return Derived{}, err
	}

	choices, err := written.choose(stages, staging)

	if err != nil {
		return Derived{}, err
	}

	roles, err := written.exactRoles(staging)

	if err != nil {
		return Derived{}, err
	}

	approved, facilities := staging.Derive(stages)

	return Derived{
		Roles:   roles,
		Choices: choices,
		Policy:  Policy{ID: written.Policy, Approve: approved, Facilities: facilities},
	}, nil
}

func (written writtenPlan) stage(seeds [][]byte, staging *loader.Staging) ([]loader.Stage, error) {
	var stages []loader.Stage

	if len(seeds) != len(written.Seeds) {
		return nil, values.Invalid
	}

	for index, seed := range seeds {
		stage, err := staging.Load(seed)

		if err != nil {
			return nil, err
		}

		if stage.Manifest.Name != written.Seeds[index] {
			return nil, values.Invalid
		}

		stages = append(stages, stage)
	}

	return stages, nil
}

func (written writtenPlan) choose(stages []loader.Stage, staging *loader.Staging) ([]Choice, error) {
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

		if err := staging.Choose(role, stages[seed].Module); err != nil {
			return choices, err
		}

		choices = append(choices, Choice{Role: role, Module: stages[seed].Module})
	}

	return choices, nil
}

func (written writtenPlan) exactRoles(staging *loader.Staging) ([]values.Contract, error) {
	var roles []values.Contract

	for _, service := range written.Roles {
		role, err := staging.Offered(service)

		if err != nil {
			return roles, err
		}

		roles = append(roles, role)
	}

	return roles, nil
}
