package loader

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

func (staging *Staging) exporting(service string) []values.Contract {
	var found []values.Contract

	for _, stage := range ordered(staging.Staged) {
		for _, exported := range stage.Manifest.Exports {
			if exported.Service == service && !slices.Contains(found, exported) {
				found = append(found, exported)
			}
		}
	}

	return found
}

func (staging *Staging) Offered(service string) (values.Contract, error) {
	return only(staging.exporting(service))
}

func (staging *Staging) Derive(modules []string) ([]libauthpol.Rule, []Facility) {
	var (
		approved   []libauthpol.Rule
		facilities []Facility
	)

	for _, module := range modules {
		manifest := staging.Staged[module].Manifest

		for _, role := range staging.roles(module, manifest) {
			for _, need := range manifest.Needs {
				approved = append(approved, libauthpol.Rule{
					Role:   role,
					Target: need.Target,
					Action: need.Action,
				})
			}

			for _, wanted := range manifest.Imports {
				service := wanted.Contract.Service

				if local(service) == "" && len(staging.exporting(service)) == 0 {
					facilities = append(facilities, Facility{Service: service, Role: role})
				}
			}
		}
	}

	return approved, facilities
}
