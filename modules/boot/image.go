//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	service "topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

type (
	derivedResult = cm.Result[service.DeriveOutputShape, service.DeriveOutput, types.Error]
	progress      = cm.Result[service.ErrorShape, bool, types.Error]
)

var (
	booted = boot.New(host{})
	busy   bool
)

func with[T any](act func(*boot.Controller) (T, error)) (T, error) {
	var none T

	if busy {
		return none, values.Busy
	}

	busy = true

	defer func() { busy = false }()

	return act(booted)
}

func start(
	given types.Plan,
	policy types.Policy,
	profile cm.List[uint8],
	releases types.Releases,
) wire.Named[types.ID] {
	declared := boot.Settings{
		Profile:  profile.Slice(),
		Policy:   policyFrom(policy),
		Releases: releasesFrom(releases),
	}

	epoch, err := with(func(live *boot.Controller) (string, error) {
		return live.Start(declared, planFrom(given))
	})

	return wire.Identified[types.ID](epoch, err)
}

func derivation(
	profile cm.List[uint8],
	releases types.Releases,
	seeds types.Artifacts,
	source cm.List[uint8],
) derivedResult {
	given := boot.Settings{Profile: profile.Slice(), Releases: releasesFrom(releases)}

	found, err := with(func(*boot.Controller) (boot.Derived, error) {
		return boot.Derive(source.Slice(), seedsFrom(seeds), given)
	})

	return wire.Answer[derivedResult](derivedTo(found), err)
}

func shutdown(epoch types.ID) wire.Unit {
	_, err := with(func(live *boot.Controller) (struct{}, error) {
		return struct{}{}, live.Shutdown(string(epoch))
	})

	return wire.Done(err)
}

func deliver(input cm.List[uint8], operation types.ID) wire.Blob {
	output, err := with(func(live *boot.Controller) ([]byte, error) {
		return live.Deliver(string(operation), input.Slice())
	})

	return wire.Answer[wire.Blob](cm.ToList(output), err)
}

func run(budget types.Amount) progress {
	more, err := with(func(live *boot.Controller) (bool, error) {
		return live.Advance(uint64(budget))
	})

	return wire.Answer[progress](more, err)
}

func init() {
	service.Exports.Start = contracts.Serve4(start)
	service.Exports.Shutdown = contracts.Serve1(shutdown)
	service.Exports.Deliver = contracts.Serve2(deliver)
	service.Exports.Derive = contracts.Serve4(derivation)
	service.Exports.Run = contracts.Serve1(run)
}
