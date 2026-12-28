//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/provide/boot"
	"topsinoty.com/os/share/contracts/types"
)

type (
	encoded       = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
	derivedResult = cm.Result[boot.DeriveOutputShape, boot.DeriveOutput, types.Error]
	progress      = cm.Result[boot.ErrorShape, bool, types.Error]
)

var (
	booted controller
	busy   bool
)

func with[T any](act func(*controller) (T, values.Failure)) (T, values.Failure) {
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

func converted(given types.Plan) plan {
	requested := plan{profile: string(given.Profile), policy: string(given.Policy)}
	for _, role := range cm.List[types.Contract](given.Roles).Slice() {
		requested.roles = append(requested.roles, wire.FromContract(role))
	}
	for _, chosen := range cm.List[types.Choice](given.Choices).Slice() {
		requested.choices = append(requested.choices, choice{role: wire.FromContract(chosen.Role), artifact: string(chosen.Artifact)})
	}
	requested.seeds = blobs(given.Seeds)
	return requested
}

func start(bundles types.Artifacts, catalog cm.List[uint8], given types.Plan, policy, profile cm.List[uint8]) wire.Named {
	declared := settings{profile: profile.Slice(), policy: policy.Slice(), catalog: catalog.Slice(), bundles: blobs(bundles)}
	epoch, failure := with(func(boot *controller) (string, values.Failure) { return boot.start(declared, converted(given), host{}) })
	return wire.Identified(epoch, failure)
}

func derivation(bundles types.Artifacts, catalog, written, profile cm.List[uint8], seeds types.Artifacts) derivedResult {
	given := settings{profile: profile.Slice(), catalog: catalog.Slice(), bundles: blobs(bundles)}
	found, failure := with(func(*controller) (derived, values.Failure) { return derive(written.Slice(), blobs(seeds), given) })
	if failure.Failed {
		return cm.Err[derivedResult](wire.Refusal(failure))
	}
	var roles []types.Contract
	for _, role := range found.roles {
		roles = append(roles, wire.ToContract(role))
	}
	var choices []types.Choice
	for _, chosen := range found.choices {
		choices = append(choices, types.Choice{Role: wire.ToContract(chosen.role), Artifact: types.ID(chosen.artifact)})
	}
	return cm.OK[derivedResult](boot.DeriveOutput{
		Roles:   types.Contracts(cm.ToList(roles)),
		Choices: types.Choices(cm.ToList(choices)),
		Policy:  cm.ToList(found.policy),
	})
}

func shutdown(epoch types.ID) wire.Unit {
	_, failure := with(func(boot *controller) (struct{}, values.Failure) {
		return struct{}{}, boot.shutdown(string(epoch), host{})
	})
	return wire.Finished(failure)
}

func deliver(input cm.List[uint8], operation types.ID) encoded {
	output, failure := with(func(boot *controller) ([]byte, values.Failure) {
		return boot.deliver(string(operation), input.Slice(), host{})
	})
	if failure.Failed {
		return cm.Err[encoded](wire.Refusal(failure))
	}
	return cm.OK[encoded](cm.ToList(output))
}

func run(budget types.Amount) progress {
	more, failure := with(func(boot *controller) (bool, values.Failure) { return boot.advance(uint64(budget), host{}) })
	if failure.Failed {
		return cm.Err[progress](wire.Refusal(failure))
	}
	return cm.OK[progress](more)
}

func init() {
	boot.Exports.Start = contracts.Serve5(start)
	boot.Exports.Shutdown = contracts.Serve1(shutdown)
	boot.Exports.Deliver = contracts.Serve2(deliver)
	boot.Exports.Derive = contracts.Serve5(derivation)
	boot.Exports.Run = contracts.Serve1(run)
}
