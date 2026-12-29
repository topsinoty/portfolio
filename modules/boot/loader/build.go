package loader

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type binding struct {
	Import
	provider string
}

func (loader *Loader) build(module string, path map[string]bool) (Instance, error) {
	stage, known := loader.Staged[module]

	if !known {
		return Instance{}, values.Missing
	}

	manifest := stage.Manifest
	bindings, err := loader.bind(module, manifest.Imports, path)

	if err != nil {
		return Instance{}, err
	}

	staged := values.Staged{
		Module:  module,
		Profile: loader.Profile,
		Image:   stage.Image,
		Limits:  loader.limits(manifest.Limits),
		Needs:   manifest.Needs,
		Roles:   loader.roles(module, manifest),
	}

	if err := loader.kernel.Stage(staged); err != nil {
		return Instance{}, err
	}

	process, thread, err := loader.kernel.Spawn(module)

	if err != nil {
		return Instance{}, err
	}

	if err := loader.admit(process, staged, bindings); err != nil {
		return Instance{}, errors.Join(loader.kernel.Kill(process), err)
	}

	instance := Instance{
		Module:  module,
		Process: process,
		Thread:  thread,
		Exports: manifest.Exports,
	}

	instance.depend(bindings)

	return instance, nil
}

func (loader *Loader) bind(
	module string,
	imports []Import,
	path map[string]bool,
) ([]binding, error) {
	var bindings []binding

	for _, found := range imports {
		facility, err := loader.facility(found.Contract.Service, module)

		if err != nil {
			return bindings, err
		}

		provider, err := loader.provider(found, facility, path)

		if err != nil && !*found.Optional {
			return bindings, err
		}

		if err != nil {
			provider = values.AbsentProvider
		}

		bindings = append(bindings, binding{Import: found, provider: provider})
	}

	return bindings, nil
}

func (loader *Loader) facility(service, module string) (string, error) {
	named := false

	for _, facility := range loader.Facilities {
		if facility.Service != service {
			continue
		}

		named = true

		if loader.bound(module, facility.Role) {
			return values.PlatformProvider, nil
		}
	}

	if named {
		return "", values.Denied
	}

	return "", nil
}

func (loader *Loader) provider(
	found Import,
	facility string,
	path map[string]bool,
) (string, error) {
	live := []string{
		systemProvider(found.Contract.Service),
		facility,
		loader.published(found.Contract),
	}

	for _, provider := range live {
		if provider != "" {
			return provider, nil
		}
	}

	candidate, err := loader.candidate(found.Contract)

	if err != nil {
		return "", err
	}

	return loader.activateWithin(candidate, path)
}

func systemProvider(service string) string {
	switch service {
	case "os.kernel#Kernel", "os.process#Process":
		return values.KernelProvider
	case "os.loader#Loader":
		return values.LoaderProvider
	case Program:
		return values.Programs
	}

	return ""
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
) error {
	if err := loader.grant(process, staged); err != nil {
		return err
	}

	if err := loader.link(process, bindings); err != nil {
		return err
	}

	return loader.kernel.Resume(process)
}

func (loader *Loader) grant(process string, staged values.Staged) error {
	for _, need := range staged.Needs {
		if !loader.Approved.Allows(staged.Roles, need.Target, need.Action) {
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

func (loader *Loader) link(process string, bindings []binding) error {
	for _, bound := range bindings {
		target := bound.provider

		if !values.Served(target) {
			located, err := loader.Locate(target)

			if err != nil {
				return err
			}

			target = located
		}

		if err := loader.kernel.Link(process, target, bound.Alias, bound.Contract); err != nil {
			return err
		}
	}

	return nil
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
