package loader

import "topsinoty.com/modules/bootloader/kernel"

type binding struct {
	alias    string
	contract kernel.Contract
	provider string
	optional bool
}

func (loader *Loader) provider(found Import, facility string, path map[string]bool, epoch *kernel.Epoch, platform kernel.Platform) (string, kernel.Failure) {
	for _, live := range []string{kernel.Local(found.Contract.Service), facility, loader.published(found.Contract)} {
		if live != "" {
			return live, kernel.Failure{}
		}
	}
	candidate, failure := loader.candidate(found.Contract)
	if failure.Failed {
		return "", failure
	}
	return loader.activateWithin(candidate, path, epoch, platform)
}

func (loader *Loader) build(module string, path map[string]bool, epoch *kernel.Epoch, platform kernel.Platform) (Instance, kernel.Failure) {
	stage, staged := loader.Staged[module]
	if !staged {
		return Instance{}, kernel.Rejected(kernel.Missing)
	}
	manifest := stage.Manifest
	var bindings []binding
	for _, found := range manifest.Imports {
		facility, failure := loader.facility(found.Contract.Service, module)
		if failure.Failed {
			return Instance{}, failure
		}
		provider, failure := loader.provider(found, facility, path, epoch, platform)
		if failure.Failed && !found.Optional {
			return Instance{}, failure
		}
		if !failure.Failed {
			bindings = append(bindings, binding{alias: found.Alias, contract: found.Contract, provider: provider, optional: found.Optional})
		}
	}
	delete(path, module)
	ceiling := epoch.Capacity.Limits
	limits := kernel.Limits{
		MemoryBytes:      min(manifest.Limits.MemoryBytes, ceiling.MemoryBytes),
		Threads:          min(manifest.Limits.Threads, ceiling.Threads),
		OutstandingCalls: min(manifest.Limits.OutstandingCalls, ceiling.OutstandingCalls),
	}
	staging := kernel.Staged{Module: module, Profile: loader.Profile, Image: stage.Image, Limits: limits, Needs: manifest.Needs, Roles: loader.roles(module, manifest)}
	process, failure := epoch.Spawn(kernel.Loader, staging, platform)
	if failure.Failed {
		return Instance{}, failure
	}
	if failure := loader.wire(module, process, manifest.Needs, bindings, epoch); failure.Failed {
		if killed := epoch.Kill(kernel.Loader, process, platform); killed.Failed {
			return Instance{}, killed
		}
		return Instance{}, failure
	}
	instance := Instance{Module: module, Process: process, Exports: manifest.Exports}
	for _, bound := range bindings {
		if kernel.Served(bound.provider) {
			continue
		}
		instance.Providers = append(instance.Providers, bound.provider)
		if !bound.optional {
			instance.Required = append(instance.Required, bound.provider)
		}
	}
	return instance, kernel.Failure{}
}

func (loader *Loader) wire(module, process string, needs []kernel.Need, bindings []binding, epoch *kernel.Epoch) kernel.Failure {
	held := loader.roles(module, loader.Staged[module].Manifest)
	for _, need := range needs {
		if !loader.Approved.Allows(held, need.Target, need.Action) {
			continue
		}
		if _, failure := epoch.Grant(kernel.Loader, kernel.Right{Subject: process, Target: need.Target, Action: need.Action}); failure.Failed {
			return failure
		}
	}
	for _, bound := range bindings {
		target := bound.provider
		if !kernel.Served(target) {
			located, failure := loader.Locate(target)
			if failure.Failed {
				return failure
			}
			target = located
		}
		if failure := epoch.Link(kernel.Loader, process, target, bound.alias, bound.contract); failure.Failed {
			return failure
		}
	}
	return epoch.Resume(kernel.Loader, process)
}
