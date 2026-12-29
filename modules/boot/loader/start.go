package loader

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

func (loader *Loader) start(attempt *activating, module, startedFor string) (*process, error) {
	earlier := len(attempt.started)
	started, err := loader.spawn(attempt, module, startedFor)

	if err != nil {
		abandoned := attempt.started[earlier:]
		attempt.started = attempt.started[:earlier]

		return nil, errors.Join(err, loader.services.abandon(abandoned))
	}

	return started, nil
}

func (loader *Loader) spawn(attempt *activating, module, startedFor string) (*process, error) {
	stage, err := loader.staging.find(module)

	if err != nil {
		return nil, err
	}

	bindings, err := loader.bindImports(attempt, stage)

	if err != nil {
		return nil, err
	}

	staged := Staged{
		Module: module,
		Image: Image{
			Profile:  stage.Manifest.Profile,
			Contents: stage.Image,
			Bundles:  bundlesOf(stage.introduced),
		},
		Limits: loader.policy.capped(stage.Manifest.Limits),
		Needs:  stage.Manifest.Needs,
		Roles:  loader.staging.rolesFilledBy(stage),
	}

	rights, err := loader.rights(stage, staged.Roles)

	if err != nil {
		return nil, err
	}

	if startedFor != "" && !slices.Contains(staged.Roles, startedFor) {
		staged.Roles = append(staged.Roles, startedFor)
	}

	if err := loader.kernel.Stage(staged); err != nil {
		return nil, err
	}

	id, thread, err := loader.kernel.Spawn(module)

	if err != nil {
		return nil, err
	}

	if err := loader.prepare(id, rights, bindings); err != nil {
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

	return loader.start(newActivating(), module, service)
}

func (policy Policy) capped(asked Limits) Limits {
	return Limits{
		MemoryBytes:      min(asked.MemoryBytes, policy.Ceiling.MemoryBytes),
		Threads:          min(asked.Threads, policy.Ceiling.Threads),
		OutstandingCalls: min(asked.OutstandingCalls, policy.Ceiling.OutstandingCalls),
	}
}

func (loader *Loader) prepare(process string, rights []Need, bindings []binding) error {
	for _, need := range rights {
		right := Right{Subject: process, Target: need.Target, Action: need.Action}

		if _, err := loader.kernel.Grant(right); err != nil {
			return err
		}
	}

	for _, bound := range bindings {
		if err := loader.link(process, bound); err != nil {
			return err
		}
	}

	return loader.kernel.Resume(process)
}

func (loader *Loader) rights(stage Stage, roles []string) ([]Need, error) {
	switch stage.origin {
	case added:
		return nil, nil
	case approved:
		return stage.Manifest.Needs, nil
	}

	var rights []Need

	for _, need := range stage.Manifest.Needs {
		err := loader.authority.Check(loader.policy.Approve, roles, need.Target, need.Action)

		if errors.Is(err, values.Denied) {
			continue
		}

		if err != nil {
			return nil, err
		}

		rights = append(rights, need)
	}

	return rights, nil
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
