package main

import (
	"cmp"
	"slices"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

type releasesOutcome = cm.Result[types.Contracts, types.Contracts, types.Error]

func listReleases() releasesOutcome {
	releases, err := wire.Take(loader.ListReleases())

	slices.SortFunc(releases.Slice(), byName)

	return wire.Answer[releasesOutcome](releases, err)
}

func byName(left, right types.Contract) int {
	return cmp.Or(
		cmp.Compare(left.Service, right.Service),
		cmp.Compare(left.Version, right.Version),
		cmp.Compare(left.Pin, right.Pin),
	)
}
