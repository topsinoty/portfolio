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
	encoded       = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
	derivedResult = cm.Result[service.DeriveOutputShape, service.DeriveOutput, types.Error]
	progress      = cm.Result[service.ErrorShape, bool, types.Error]
)

var (
	booted boot.Controller
	busy   bool
)

func with[T any](act func(*boot.Controller) (T, values.Failure)) (T, values.Failure) {
	var none T

	if busy {
		return none, values.Rejected(values.Busy)
	}

	busy = true

	defer func() { busy = false }()

	return act(&booted)
}

func blobs(given types.Artifacts) [][]byte {
	var found [][]byte

	for _, blob := range cm.List[cm.List[uint8]](given).Slice() {
		found = append(found, blob.Slice())
	}

	return found
}

func converted(given types.Plan) boot.Plan {
	requested := boot.Plan{Profile: string(given.Profile), Policy: string(given.Policy)}

	for _, role := range cm.List[types.Contract](given.Roles).Slice() {
		requested.Roles = append(requested.Roles, wire.FromContract(role))
	}

	for _, chosen := range cm.List[types.Choice](given.Choices).Slice() {
		requested.Choices = append(
			requested.Choices,
			boot.Choice{Role: wire.FromContract(chosen.Role), Artifact: string(chosen.Artifact)},
		)
	}

	requested.Seeds = blobs(given.Seeds)

	return requested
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

	epoch, failure := with(func(live *boot.Controller) (string, values.Failure) {
		return live.Start(declared, converted(given), host{})
	})

	return wire.Identified(epoch, failure)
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

	found, failure := with(func(*boot.Controller) (boot.Derived, values.Failure) {
		return boot.Derive(written.Slice(), blobs(seeds), given)
	})

	if failure.Failed {
		return cm.Err[derivedResult](wire.Refusal(failure))
	}

	var roles []types.Contract

	for _, role := range found.Roles {
		roles = append(roles, wire.ToContract(role))
	}

	var choices []types.Choice

	for _, chosen := range found.Choices {
		choices = append(
			choices,
			types.Choice{Role: wire.ToContract(chosen.Role), Artifact: types.ID(chosen.Artifact)},
		)
	}

	return cm.OK[derivedResult](service.DeriveOutput{
		Roles:   types.Contracts(cm.ToList(roles)),
		Choices: types.Choices(cm.ToList(choices)),
		Policy:  cm.ToList(found.Policy),
	})
}

func shutdown(epoch types.ID) wire.Unit {
	_, failure := with(func(live *boot.Controller) (struct{}, values.Failure) {
		return struct{}{}, live.Shutdown(string(epoch), host{})
	})

	return wire.Finished(failure)
}

func deliver(input cm.List[uint8], operation types.ID) encoded {
	output, failure := with(func(live *boot.Controller) ([]byte, values.Failure) {
		return live.Deliver(string(operation), input.Slice(), host{})
	})

	if failure.Failed {
		return cm.Err[encoded](wire.Refusal(failure))
	}

	return cm.OK[encoded](cm.ToList(output))
}

func run(budget types.Amount) progress {
	more, failure := with(func(live *boot.Controller) (bool, values.Failure) {
		return live.Advance(uint64(budget), host{})
	})

	if failure.Failed {
		return cm.Err[progress](wire.Refusal(failure))
	}

	return cm.OK[progress](more)
}

func init() {
	service.Exports.Start = contracts.Serve5(start)
	service.Exports.Shutdown = contracts.Serve1(shutdown)
	service.Exports.Deliver = contracts.Serve2(deliver)
	service.Exports.Derive = contracts.Serve5(derivation)
	service.Exports.Run = contracts.Serve1(run)
}
