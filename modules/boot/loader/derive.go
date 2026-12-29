package loader

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

func (staging *Staging) Offered(service string) (values.Contract, error) {
	return only(staging.exportsOf(service))
}

func (staging *Staging) Derive(seeds []Stage) ([]libauthpol.Rule, []Facility) {
	var (
		approved   []libauthpol.Rule
		facilities []Facility
	)

	for _, seed := range seeds {
		for _, role := range staging.rolesFilledBy(seed) {
			for _, need := range seed.Manifest.Needs {
				approved = append(approved, libauthpol.Rule{
					Role:   role,
					Target: need.Target,
					Action: need.Action,
				})
			}

			for _, wanted := range seed.Manifest.Imports {
				service := wanted.Contract.Service

				if systemProvider(service) == "" && len(staging.exportsOf(service)) == 0 {
					facilities = append(facilities, Facility{Service: service, Role: role})
				}
			}
		}
	}

	return approved, facilities
}

func (staging *Staging) exportsOf(service string) []values.Contract {
	var found []values.Contract

	for _, stage := range ordered(staging.staged) {
		for _, exported := range stage.Manifest.Exports {
			if exported.Service == service && !slices.Contains(found, exported) {
				found = append(found, exported)
			}
		}
	}

	return found
}
