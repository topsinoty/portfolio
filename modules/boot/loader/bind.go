package loader

import "github.com/topsinoty/topsi-lib/go/values"

type binding struct {
	Import
	instance string
	provider string
}

func (loader *Loader) bindImports(attempt *activating, stage Stage) ([]binding, error) {
	var bindings []binding

	for _, wanted := range stage.Manifest.Imports {
		bound, err := loader.bind(attempt, stage.Module, wanted)

		if err != nil {
			return nil, err
		}

		bindings = append(bindings, bound)
	}

	return bindings, nil
}

func (loader *Loader) bind(attempt *activating, module string, wanted Import) (binding, error) {
	service := wanted.Contract.Service
	linkable, err := loader.mayLinkFacility(module, service)

	if err != nil {
		return binding{}, err
	}

	if provider := systemProvider(service); provider != "" {
		return binding{Import: wanted, provider: provider}, nil
	}

	if linkable {
		return binding{Import: wanted, provider: PlatformProvider}, nil
	}

	instance, err := loader.require(attempt, wanted.Contract)

	if err == nil {
		return binding{Import: wanted, instance: instance}, nil
	}

	if *wanted.Optional {
		return binding{Import: wanted, provider: AbsentProvider}, nil
	}

	return binding{}, err
}

func (loader *Loader) mayLinkFacility(module, service string) (bool, error) {
	named := false

	for _, facility := range loader.policy.Facilities {
		if facility.Service != service {
			continue
		}

		if loader.staging.fills(module, facility.Role) {
			return true, nil
		}

		named = true
	}

	if named {
		return false, values.Denied
	}

	return false, nil
}

func systemProvider(service string) string {
	switch service {
	case "os.kernel#Kernel", "os.process#Process":
		return KernelProvider
	case "os.loader#Loader":
		return LoaderProvider
	case ProgramService:
		return ProgramsProvider
	}

	return ""
}

func dependenciesOf(bindings []binding) []dependency {
	var dependencies []dependency

	for _, bound := range bindings {
		if bound.instance != "" {
			dependencies = append(dependencies, dependency{instance: bound.instance, required: !*bound.Optional})
		}
	}

	return dependencies
}
