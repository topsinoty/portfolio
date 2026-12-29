package loader

import (
	"errors"

	"github.com/topsinoty/topsi-lib/go/values"
)

func (loader *Loader) start(path activating, module string) (*process, error) {
	stage, err := loader.staging.find(module)

	if err != nil {
		return nil, err
	}

	bindings, err := loader.bindImports(path, stage)

	if err != nil {
		return nil, err
	}

	staged := Staged{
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

	id, thread, err := loader.kernel.Spawn(module)

	if err != nil {
		return nil, err
	}

	if err := loader.prepare(id, staged, bindings); err != nil {
		return nil, errors.Join(loader.kernel.Kill(id), err)
	}

	return &process{
		kernel:       loader.kernel,
		id:           id,
		module:       module,
		thread:       thread,
		exports:      stage.Manifest.Exports,
		dependencies: dependenciesOf(bindings),
	}, nil
}

func (loader *Loader) startNamed(name, service string) (*process, error) {
	module, err := loader.staging.moduleNamed(name, service)

	if err != nil {
		return nil, err
	}

	return loader.start(activating{}, module)
}

func (policy Policy) capped(asked Limits) Limits {
	return Limits{
		MemoryBytes:      min(asked.MemoryBytes, policy.Ceiling.MemoryBytes),
		Threads:          min(asked.Threads, policy.Ceiling.Threads),
		OutstandingCalls: min(asked.OutstandingCalls, policy.Ceiling.OutstandingCalls),
	}
}

func (loader *Loader) prepare(process string, staged Staged, bindings []binding) error {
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

func (loader *Loader) grantApproved(process string, staged Staged) error {
	for _, need := range staged.Needs {
		err := loader.authority.Check(loader.policy.Approve, staged.Roles, need.Target, need.Action)

		if errors.Is(err, values.Denied) {
			continue
		}

		if err != nil {
			return err
		}

		right := Right{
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
	provider := bound.provider

	if bound.instance != "" {
		located, err := loader.Locate(bound.instance)

		if err != nil {
			return err
		}

		provider = located
	}

	return loader.kernel.Link(process, provider, bound.Alias, bound.Contract)
}
