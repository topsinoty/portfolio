//go:build tinygo.wasm

package main

import (
	"cmp"
	"slices"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/provide/catalog"
	"topsinoty.com/os/share/contracts/types"
)

type (
	listed = cm.Result[catalog.Contracts, catalog.Contracts, types.Error]
	got    = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
)

func list() listed {
	found := loader.ListReleases()

	if failure := found.Err(); failure != nil {
		return cm.Err[listed](*failure)
	}

	releases := slices.SortedFunc(
		slices.Values(cm.List[types.Contract](*found.OK()).Slice()),
		func(left, right types.Contract) int {
			return cmp.Or(
				cmp.Compare(left.Service, right.Service),
				cmp.Compare(left.Version, right.Version),
				cmp.Compare(left.Pin, right.Pin),
			)
		},
	)

	return cm.OK[listed](catalog.Contracts(cm.ToList(releases)))
}

func get(contract types.Contract) got {
	return loader.GetRelease(contract)
}

func init() {
	catalog.Exports.List = contracts.Serve0(list)
	catalog.Exports.Get = contracts.Serve1(get)
}
