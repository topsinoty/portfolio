//go:build tinygo.wasm

package main

import (
	"cmp"
	"embed"
	"encoding/json"
	"slices"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/catalog/build/gen/os/catalog/catalog"
	"topsinoty.com/modules/catalog/build/gen/os/types/types"
	"topsinoty.com/modules/contracts"
)

//go:embed build/contracts
var trusted embed.FS

type (
	listed = cm.Result[catalog.Contracts, catalog.Contracts, types.Error]
	got    = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
)

type release struct {
	Service   types.ID `json:"service"`
	Version   types.ID `json:"version"`
	Pin       types.ID `json:"pin"`
	Interface string   `json:"interface"`
}

func refused(reason types.Reason) got {
	return cm.Err[got](types.ErrorRejected(types.Rejected{Reason: reason}))
}

func releases() ([]release, bool) {
	var found []release
	data, failure := trusted.ReadFile("build/contracts/catalog.json")
	if failure != nil || json.Unmarshal(data, &found) != nil {
		return found, false
	}
	return found, true
}

func triple(entry release) types.Contract {
	return types.Contract{Service: entry.Service, Version: entry.Version, Pin: entry.Pin}
}

func list() listed {
	found, sound := releases()
	if !sound {
		return cm.Err[listed](types.ErrorRejected(types.Rejected{Reason: types.ReasonInvalid}))
	}
	sorted := []types.Contract{}
	for _, entry := range found {
		sorted = append(sorted, triple(entry))
	}
	slices.SortFunc(sorted, func(left, right types.Contract) int {
		return cmp.Or(cmp.Compare(left.Service, right.Service), cmp.Compare(left.Version, right.Version), cmp.Compare(left.Pin, right.Pin))
	})
	return cm.OK[listed](catalog.Contracts(cm.ToList(sorted)))
}

func get(contract types.Contract) got {
	if contract.Service == "" || contract.Version == "" || contract.Pin == "" {
		return refused(types.ReasonInvalid)
	}
	found, sound := releases()
	if !sound {
		return refused(types.ReasonInvalid)
	}
	for _, entry := range found {
		_, name, named := strings.Cut(entry.Interface, "/")
		if triple(entry) != contract || !named {
			continue
		}
		bundle, failure := trusted.ReadFile("build/contracts/bundles/" + name + ".json")
		if failure != nil {
			return refused(types.ReasonMissing)
		}
		return cm.OK[got](cm.ToList(bundle))
	}
	return refused(types.ReasonMissing)
}

func init() {
	catalog.Exports.List = contracts.Serve0(list)
	catalog.Exports.Get = contracts.Serve1(get)
}
