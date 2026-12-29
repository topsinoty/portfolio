package loader

import "topsinoty.com/modules/contracts/values"

type binding struct {
	Import
	provider string
}

func (loader *Loader) bindImports(path activating, stage Stage) ([]binding, error) {
	var bindings []binding

	for _, wanted := range stage.Manifest.Imports {
		linkable, err := loader.mayLinkFacility(stage.Module, wanted.Contract.Service)

		if err != nil {
			return nil, err
		}

		provider := systemProvider(wanted.Contract.Service)

		switch {
		case provider != "":
		case linkable:
			provider = values.PlatformProvider
		default:
			provider, err = loader.requireDuring(path, wanted.Contract)
		}

		if err != nil && !*wanted.Optional {
			return nil, err
		}

		if err != nil {
			provider = values.AbsentProvider
		}

		bindings = append(bindings, binding{Import: wanted, provider: provider})
	}

	return bindings, nil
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
		return values.KernelProvider
	case "os.loader#Loader":
		return values.LoaderProvider
	case programService:
		return values.Programs
	}

	return ""
}

func dependenciesOf(bindings []binding) []dependency {
	var dependencies []dependency

	for _, bound := range bindings {
		if !values.Served(bound.provider) {
			dependencies = append(dependencies, dependency{provider: bound.provider, required: !*bound.Optional})
		}
	}

	return dependencies
}
