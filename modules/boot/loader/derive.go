package loader

import (
	"topsinoty.com/modules/libauthpol"
)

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

				if systemProvider(service) == "" && len(staging.exporting(service)) == 0 {
					facilities = append(facilities, Facility{Service: service, Role: role})
				}
			}
		}
	}

	return approved, facilities
}
