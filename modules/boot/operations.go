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

type operations struct {
	controller *boot.Controller
	busy       bool
}

func exclusively[T any](served *operations, act func() (T, error)) (T, error) {
	if served.busy {
		var none T

		return none, values.Busy
	}

	served.busy = true

	defer func() { served.busy = false }()

	return act()
}

func (served *operations) start(
	plan types.Plan,
	policy types.Policy,
	profile cm.List[uint8],
	releases types.Releases,
) wire.Named[types.ID] {
	epoch, err := exclusively(served, func() (string, error) {
		settings := boot.Settings{
			Profile:  profile.Slice(),
			Policy:   fromPolicy(policy),
			Releases: fromReleases(releases),
		}

		return served.controller.Start(settings, fromPlan(plan))
	})

	return wire.Identified[types.ID](epoch, err)
}

func (served *operations) shutdown(epoch types.ID) wire.Unit {
	_, err := exclusively(served, func() (struct{}, error) {
		return struct{}{}, served.controller.Shutdown(string(epoch))
	})

	return wire.Done(err)
}

func (served *operations) deliver(input cm.List[uint8], operation types.ID) wire.Blob {
	output, err := exclusively(served, func() ([]byte, error) {
		return served.controller.Deliver(string(operation), input.Slice())
	})

	return wire.Answer[wire.Blob](cm.ToList(output), err)
}

func (served *operations) run(budget types.Amount) readyResult {
	ready, err := exclusively(served, func() (bool, error) {
		return served.controller.Advance(uint64(budget))
	})

	return wire.Answer[readyResult](ready, err)
}

func (served *operations) derive(
	profile cm.List[uint8],
	releases types.Releases,
	seeds types.Artifacts,
	source cm.List[uint8],
) derivedResult {
	derived, err := exclusively(served, func() (boot.Derived, error) {
		settings := boot.Settings{Profile: profile.Slice(), Releases: fromReleases(releases)}

		return boot.Derive(source.Slice(), fromArtifacts(seeds), settings)
	})

	return wire.Answer[derivedResult](toDerived(derived), err)
}
