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
	booted boot.Controller
	busy   bool
)

func with[T any](act func(*boot.Controller) (T, error)) (T, error) {
	var none T

	if busy {
		return none, values.Busy
	}

	busy = true

	defer func() { busy = false }()

	return act(&booted)
}

func blobs(given types.Artifacts) [][]byte {
	return wire.Each(given.Slice(), func(blob cm.List[uint8]) []byte { return blob.Slice() })
}

func converted(given types.Plan) boot.Plan {
	return boot.Plan{
		Profile: string(given.Profile),
		Policy:  string(given.Policy),
		Roles:   wire.Each(given.Roles.Slice(), wire.FromContract),
		Choices: wire.Each(given.Choices.Slice(), func(chosen types.Choice) boot.Choice {
			return boot.Choice{Role: wire.FromContract(chosen.Role), Artifact: string(chosen.Artifact)}
		}),
		Seeds: blobs(given.Seeds),
	}
}

func start(
	bundles types.Artifacts,
	catalog cm.List[uint8],
	given types.Plan,
	policy, profile cm.List[uint8],
) wire.Named {
	declared := boot.Settings{
		Profile: profile.Slice(),
		Policy:  policy.Slice(),
		Catalog: catalog.Slice(),
		Bundles: blobs(bundles),
	}

	epoch, err := with(func(live *boot.Controller) (string, error) {
		return live.Start(declared, converted(given), host{})
	})

	return wire.Identified(epoch, err)
}

func derivation(
	bundles types.Artifacts,
	catalog, written, profile cm.List[uint8],
	seeds types.Artifacts,
) derivedResult {
	given := boot.Settings{
		Profile: profile.Slice(),
		Catalog: catalog.Slice(),
		Bundles: blobs(bundles),
	}

	found, err := with(func(*boot.Controller) (boot.Derived, error) {
		return boot.Derive(written.Slice(), blobs(seeds), given)
	})

	choices := wire.Each(found.Choices, func(chosen boot.Choice) types.Choice {
		return types.Choice{Role: wire.ToContract(chosen.Role), Artifact: types.ID(chosen.Artifact)}
	})

	return wire.Answer[derivedResult](service.DeriveOutput{
		Roles:   types.Contracts(cm.ToList(wire.Each(found.Roles, wire.ToContract))),
		Choices: types.Choices(cm.ToList(choices)),
		Policy:  cm.ToList(found.Policy),
	}, err)
}

func shutdown(epoch types.ID) wire.Unit {
	_, err := with(func(live *boot.Controller) (struct{}, error) {
		return struct{}{}, live.Shutdown(string(epoch), host{})
	})

	return wire.Done(err)
}

func deliver(input cm.List[uint8], operation types.ID) wire.Blob {
	output, err := with(func(live *boot.Controller) ([]byte, error) {
		return live.Deliver(string(operation), input.Slice(), host{})
	})

	return wire.Answer[wire.Blob](cm.ToList(output), err)
}

func run(budget types.Amount) progress {
	more, err := with(func(live *boot.Controller) (bool, error) {
		return live.Advance(uint64(budget), host{})
	})

	return wire.Answer[progress](more, err)
}

func init() {
	service.Exports.Start = contracts.Serve5(start)
	service.Exports.Shutdown = contracts.Serve1(shutdown)
	service.Exports.Deliver = contracts.Serve2(deliver)
	service.Exports.Derive = contracts.Serve5(derivation)
	service.Exports.Run = contracts.Serve1(run)
}
