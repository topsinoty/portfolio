package loader

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

func (loader *Loader) start(path activating, module string) (*instance, error) {
	stage, err := loader.staging.find(module)

	if err != nil {
		return nil, err
	}

	bindings, err := loader.bindImports(path, stage)

	if err != nil {
		return nil, err
	}

	staged := values.Staged{
		Module:  module,
		Profile: stage.Manifest.Profile,
		Image:   stage.Image,
		Limits:  loader.policy.capped(stage.Manifest.Limits),
		Needs:   stage.Manifest.Needs,
		Roles:   loader.staging.rolesFilledBy(stage),
	}

	if err := loader.kernel.Stage(staged); err != nil {
		return nil, err
	}

	process, thread, err := loader.kernel.Spawn(module)

	if err != nil {
		return nil, err
	}

	if err := loader.prepare(process, staged, bindings); err != nil {
		return nil, errors.Join(loader.kernel.Kill(process), err)
	}

	return &instance{
		module:       module,
		process:      process,
		thread:       thread,
		exports:      stage.Manifest.Exports,
		dependencies: dependenciesOf(bindings),
	}, nil
}

func (policy Policy) capped(asked values.Limits) values.Limits {
	return values.Limits{
		MemoryBytes:      min(asked.MemoryBytes, policy.Ceiling.MemoryBytes),
		Threads:          min(asked.Threads, policy.Ceiling.Threads),
		OutstandingCalls: min(asked.OutstandingCalls, policy.Ceiling.OutstandingCalls),
	}
}

func (loader *Loader) prepare(process string, staged values.Staged, bindings []binding) error {
	if err := loader.grantApproved(process, staged); err != nil {
		return err
	}

	for _, bound := range bindings {
		if err := loader.link(process, bound); err != nil {
			return err
		}
	}

	return loader.kernel.Resume(process)
}

func (loader *Loader) grantApproved(process string, staged values.Staged) error {
	for _, need := range staged.Needs {
		if !loader.policy.Approved.Allows(staged.Roles, need.Target, need.Action) {
			continue
		}

		right := values.Right{
			Subject: process,
			Target:  need.Target,
			Action:  need.Action,
		}

		if _, err := loader.kernel.Grant(right); err != nil {
			return err
		}
	}

	return nil
}

func (loader *Loader) link(process string, bound binding) error {
	target := bound.provider

	if !values.Served(target) {
		located, err := loader.Locate(target)

		if err != nil {
			return err
		}

		target = located
	}

	return loader.kernel.Link(process, target, bound.Alias, bound.Contract)
}
