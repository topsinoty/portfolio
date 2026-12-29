package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	provided "topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

type (
	runResult    = cm.Result[provided.ErrorShape, bool, types.Error]
	deriveResult = cm.Result[provided.DeriveOutputShape, provided.DeriveOutput, types.Error]
)

func Export(boot *core.Controller) {
	provided.Exports.Start = contracts.Serve4(func(
		plan provided.Plan,
		policy provided.Policy,
		profile cm.List[uint8],
		releases provided.Releases,
	) wire.Named[types.ID] {
		settings := core.Settings{
			Profile:  profile.Slice(),
			Policy:   fromPolicy(policy),
			Releases: fromReleases(releases),
		}

		return wire.Identified[types.ID](boot.Start(settings, fromPlan(plan)))
	})

	provided.Exports.Shutdown = contracts.Serve1(func(epoch types.ID) wire.Unit {
		return wire.Done(boot.Shutdown(string(epoch)))
	})

	provided.Exports.Deliver = contracts.Serve2(func(input cm.List[uint8], operation types.ID) wire.Blob {
		output, err := boot.Deliver(string(operation), input.Slice())

		return wire.Answer[wire.Blob](cm.ToList(output), err)
	})

	provided.Exports.Run = contracts.Serve1(func(budget types.Amount) runResult {
		ready, err := boot.Advance(uint64(budget))

		return wire.Answer[runResult](ready, err)
	})

	provided.Exports.Derive = contracts.Serve4(func(
		profile cm.List[uint8],
		releases provided.Releases,
		seeds provided.Artifacts,
		source cm.List[uint8],
	) deriveResult {
		settings := core.Settings{Profile: profile.Slice(), Releases: fromReleases(releases)}
		derived, err := boot.Derive(source.Slice(), fromArtifacts(seeds), settings)

		return wire.Answer[deriveResult](toDerived(derived), err)
	})
}
