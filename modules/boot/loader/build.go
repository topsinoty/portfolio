package loader

import "topsinoty.com/modules/contracts/values"

type binding struct {
	Import
	provider string
}

func (loader *Loader) build(module string, path map[string]bool, kernel Kernel) (Instance, values.Failure) {
	stage, known := loader.Staged[module]

	if !known {
		return Instance{}, values.Rejected(values.Missing)
	}

	manifest := stage.Manifest
	bindings, failure := loader.bind(module, manifest.Imports, path, kernel)

	if failure.Failed {
		return Instance{}, failure
	}

	delete(path, module)

	staged := values.Staged{
		Module:  module,
		Profile: loader.Profile,
		Image:   stage.Image,
		Limits:  loader.limits(manifest.Limits),
		Needs:   manifest.Needs,
		Roles:   loader.roles(module, manifest),
	}

	if failure := kernel.Stage(staged); failure.Failed {
		return Instance{}, failure
	}

	process, thread, failure := kernel.Spawn(module)

	if failure.Failed {
		return Instance{}, failure
	}

	if failure := loader.admit(process, staged, bindings, kernel); failure.Failed {
		if killed := kernel.Kill(process); killed.Failed {
			return Instance{}, killed
		}

		return Instance{}, failure
	}

	instance := Instance{
		Module:  module,
		Process: process,
		Thread:  thread,
		Exports: manifest.Exports,
	}

	instance.depend(bindings)

	return instance, values.Failure{}
}

func (loader *Loader) bind(
	module string,
	imports []Import,
	path map[string]bool,
	kernel Kernel,
) ([]binding, values.Failure) {
	var bindings []binding

	for _, found := range imports {
		facility, failure := loader.facility(found.Contract.Service, module)

		if failure.Failed {
			return bindings, failure
		}

		provider, failure := loader.provider(found, facility, path, kernel)

		if failure.Failed && !*found.Optional {
			return bindings, failure
		}

		if failure.Failed {
			provider = values.AbsentProvider
		}

		bindings = append(bindings, binding{Import: found, provider: provider})
	}

	return bindings, values.Failure{}
}

func (loader *Loader) provider(
	found Import,
	facility string,
	path map[string]bool,
	kernel Kernel,
) (string, values.Failure) {
	for _, live := range []string{local(found.Contract.Service), facility, loader.published(found.Contract)} {
		if live != "" {
			return live, values.Failure{}
		}
	}

	candidate, failure := loader.candidate(found.Contract)

	if failure.Failed {
		return "", failure
	}

	return loader.activateWithin(candidate, path, kernel)
}

func (loader *Loader) limits(asked values.Limits) values.Limits {
	return values.Limits{
		MemoryBytes:      min(asked.MemoryBytes, loader.Ceiling.MemoryBytes),
		Threads:          min(asked.Threads, loader.Ceiling.Threads),
		OutstandingCalls: min(asked.OutstandingCalls, loader.Ceiling.OutstandingCalls),
	}
}

func (loader *Loader) admit(
	process string,
	staged values.Staged,
	bindings []binding,
	kernel Kernel,
) values.Failure {
	if failure := loader.grant(process, staged, kernel); failure.Failed {
		return failure
	}

	if failure := loader.link(process, bindings, kernel); failure.Failed {
		return failure
	}

	return kernel.Resume(process)
}

func (loader *Loader) grant(process string, staged values.Staged, kernel Kernel) values.Failure {
	for _, need := range staged.Needs {
		if !loader.Approved.Allows(staged.Roles, need.Target, need.Action) {
			continue
		}

		right := values.Right{
			Subject: process,
			Target:  need.Target,
			Action:  need.Action,
		}

		if _, failure := kernel.Grant(right); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}

func (loader *Loader) link(process string, bindings []binding, kernel Kernel) values.Failure {
	for _, bound := range bindings {
		target := bound.provider

		if !values.Served(target) {
			located, failure := loader.Locate(target)

			if failure.Failed {
				return failure
			}

			target = located
		}

		if failure := kernel.Link(process, target, bound.Alias, bound.Contract); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}

func (instance *Instance) depend(bindings []binding) {
	for _, bound := range bindings {
		if values.Served(bound.provider) {
			continue
		}

		instance.Providers = append(instance.Providers, bound.provider)

		if !*bound.Optional {
			instance.Required = append(instance.Required, bound.provider)
		}
	}
}
