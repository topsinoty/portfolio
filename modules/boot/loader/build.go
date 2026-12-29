package loader

import "topsinoty.com/modules/contracts/values"

type binding struct {
	alias    string
	contract values.Contract
	provider string
	optional bool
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

func (loader *Loader) build(module string, path map[string]bool, kernel Kernel) (Instance, values.Failure) {
	stage, staged := loader.Staged[module]

	if !staged {
		return Instance{}, values.Rejected(values.Missing)
	}

	manifest := stage.Manifest

	var bindings []binding

	for _, found := range manifest.Imports {
		facility, failure := loader.facility(found.Contract.Service, module)

		if failure.Failed {
			return Instance{}, failure
		}

		provider, failure := loader.provider(found, facility, path, kernel)

		if failure.Failed && !*found.Optional {
			return Instance{}, failure
		}

		if failure.Failed {
			provider = values.AbsentProvider
		}

		bindings = append(bindings, binding{
			alias:    found.Alias,
			contract: found.Contract,
			provider: provider,
			optional: *found.Optional,
		})
	}

	delete(path, module)

	ceiling := loader.Ceiling
	limits := values.Limits{
		MemoryBytes:      min(manifest.Limits.MemoryBytes, ceiling.MemoryBytes),
		Threads:          min(manifest.Limits.Threads, ceiling.Threads),
		OutstandingCalls: min(manifest.Limits.OutstandingCalls, ceiling.OutstandingCalls),
	}

	staging := values.Staged{
		Module:  module,
		Profile: loader.Profile,
		Image:   stage.Image,
		Limits:  limits,
		Needs:   manifest.Needs,
		Roles:   loader.roles(module, manifest),
	}

	if failure := kernel.Stage(staging); failure.Failed {
		return Instance{}, failure
	}

	process, thread, failure := kernel.Spawn(module)

	if failure.Failed {
		return Instance{}, failure
	}

	if failure := loader.wire(module, process, manifest.Needs, bindings, kernel); failure.Failed {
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

	for _, bound := range bindings {
		if values.Served(bound.provider) {
			continue
		}

		instance.Providers = append(instance.Providers, bound.provider)

		if !bound.optional {
			instance.Required = append(instance.Required, bound.provider)
		}
	}

	return instance, values.Failure{}
}

func (loader *Loader) wire(
	module, process string,
	needs []values.Need,
	bindings []binding,
	kernel Kernel,
) values.Failure {
	held := loader.roles(module, loader.Staged[module].Manifest)

	for _, need := range needs {
		if !loader.Approved.Allows(held, need.Target, need.Action) {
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

	for _, bound := range bindings {
		target := bound.provider

		if !values.Served(target) {
			located, failure := loader.Locate(target)

			if failure.Failed {
				return failure
			}

			target = located
		}

		if failure := kernel.Link(process, target, bound.alias, bound.contract); failure.Failed {
			return failure
		}
	}

	return kernel.Resume(process)
}
