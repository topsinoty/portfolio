package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	service "topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

type (
	readyResult   = cm.Result[service.ErrorShape, bool, types.Error]
	derivedResult = cm.Result[service.DeriveOutputShape, service.DeriveOutput, types.Error]
)

var (
	controller = boot.New(system{})
	busy       bool
)

func exclusively[T any](act func() (T, error)) (T, error) {
	if busy {
		var none T

		return none, values.Busy
	}

	busy = true

	defer func() { busy = false }()

	return act()
}

func start(
	plan types.Plan,
	policy types.Policy,
	profile cm.List[uint8],
	releases types.Releases,
) wire.Named[types.ID] {
	epoch, err := exclusively(func() (string, error) {
		settings := boot.Settings{
			Profile:  profile.Slice(),
			Policy:   fromPolicy(policy),
			Releases: fromReleases(releases),
		}

		return controller.Start(settings, fromPlan(plan))
	})

	return wire.Identified[types.ID](epoch, err)
}

func shutdown(epoch types.ID) wire.Unit {
	_, err := exclusively(func() (struct{}, error) {
		return struct{}{}, controller.Shutdown(string(epoch))
	})

	return wire.Done(err)
}

func deliver(input cm.List[uint8], operation types.ID) wire.Blob {
	output, err := exclusively(func() ([]byte, error) {
		return controller.Deliver(string(operation), input.Slice())
	})

	return wire.Answer[wire.Blob](cm.ToList(output), err)
}

func run(budget types.Amount) readyResult {
	ready, err := exclusively(func() (bool, error) {
		return controller.Advance(uint64(budget))
	})

	return wire.Answer[readyResult](ready, err)
}

func derive(
	profile cm.List[uint8],
	releases types.Releases,
	seeds types.Artifacts,
	source cm.List[uint8],
) derivedResult {
	derived, err := exclusively(func() (boot.Derived, error) {
		settings := boot.Settings{Profile: profile.Slice(), Releases: fromReleases(releases)}

		return boot.Derive(source.Slice(), fromArtifacts(seeds), settings)
	})

	return wire.Answer[derivedResult](toDerived(derived), err)
}
