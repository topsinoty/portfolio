package loader

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

func (loader *Loader) exporting(service string) []values.Contract {
	var found []values.Contract
	for _, module := range ordered(loader.Staged) {
		for _, exported := range loader.Staged[module].Manifest.Exports {
			if exported.Service == service && !slices.Contains(found, exported) {
				found = append(found, exported)
			}
		}
	}
	return found
}

func (loader *Loader) Offered(service string) (values.Contract, values.Failure) {
	found := loader.exporting(service)
	switch len(found) {
	case 0:
		return values.Contract{}, values.Rejected(values.Missing)
	case 1:
		return found[0], values.Failure{}
	}
	return values.Contract{}, values.Rejected(values.Conflict)
}

func (loader *Loader) Derive(modules []string) ([]libauthpol.Rule, []Facility) {
	approved, facilities := []libauthpol.Rule{}, []Facility{}
	for _, module := range modules {
		manifest := loader.Staged[module].Manifest
		for _, role := range loader.roles(module, manifest) {
			for _, need := range manifest.Needs {
				approved = append(approved, libauthpol.Rule{Role: role, Target: need.Target, Action: need.Action})
			}
			for _, wanted := range manifest.Imports {
				service := wanted.Contract.Service
				if local(service) == "" && len(loader.exporting(service)) == 0 {
					facilities = append(facilities, Facility{Service: service, Role: role})
				}
			}
		}
	}
	return approved, facilities
}
