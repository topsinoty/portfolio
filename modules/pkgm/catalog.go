//go:build tinygo.wasm

package main

import (
	"cmp"
	"slices"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/provide/catalog"
	"topsinoty.com/os/share/contracts/types"
)

type listed = cm.Result[types.Contracts, types.Contracts, types.Error]

func list() listed {
	found, failure := wire.Take(loader.ListReleases())

	releases := slices.SortedFunc(
		slices.Values(found.Slice()),
		func(left, right types.Contract) int {
			return cmp.Or(
				cmp.Compare(left.Service, right.Service),
				cmp.Compare(left.Version, right.Version),
				cmp.Compare(left.Pin, right.Pin),
			)
		},
	)

	return wire.Answer[listed](types.Contracts(cm.ToList(releases)), failure)
}

func init() {
	catalog.Exports.List = contracts.Serve0(list)
	catalog.Exports.Get = contracts.Serve1(loader.GetRelease)
}
