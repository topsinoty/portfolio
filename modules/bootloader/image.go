//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/provide/boot"
	kernelcontract "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/types"
)

type (
	unit       = cm.Result[types.Error, struct{}, types.Error]
	identified = cm.Result[string, types.ID, types.Error]
	encoded    = cm.Result[cm.List[uint8], cm.List[uint8], types.Error]
	progress   = cm.Result[kernelcontract.ErrorShape, bool, types.Error]
)

var (
	booted controller
	busy   bool
)

func with[T any](act func(*controller) (T, kernel.Failure)) (T, kernel.Failure) {
	var none T
	if busy {
		return none, kernel.Rejected(kernel.Busy)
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
		requested.roles = append(requested.roles, fromContract(role))
	}
	for _, chosen := range cm.List[types.Choice](given.Choices).Slice() {
		requested.choices = append(requested.choices, choice{role: fromContract(chosen.Role), artifact: string(chosen.Artifact)})
	}
	requested.seeds = blobs(given.Seeds)
	return requested
}

func fromContract(given types.Contract) kernel.Contract {
	return kernel.Contract{Pin: string(given.Pin), Service: string(given.Service), Version: string(given.Version)}
}

func start(bundles types.Artifacts, catalog cm.List[uint8], given types.Plan, policy, profile cm.List[uint8]) identified {
	declared := settings{profile: profile.Slice(), policy: policy.Slice(), catalog: catalog.Slice(), bundles: blobs(bundles)}
	epoch, failure := with(func(boot *controller) (string, kernel.Failure) { return boot.start(declared, converted(given), host{}) })
	if failure.Failed {
		return cm.Err[identified](refusal(failure))
	}
	return cm.OK[identified](types.ID(epoch))
}

func shutdown(epoch types.ID) unit {
	_, failure := with(func(boot *controller) (struct{}, kernel.Failure) {
		return struct{}{}, boot.shutdown(string(epoch), host{})
	})
	return finished(failure)
}

func deliver(input cm.List[uint8], operation types.ID) encoded {
	output, failure := with(func(boot *controller) ([]byte, kernel.Failure) {
		return boot.deliver(string(operation), input.Slice(), host{})
	})
	if failure.Failed {
		return cm.Err[encoded](refusal(failure))
	}
	return cm.OK[encoded](cm.ToList(output))
}

func dispatchRun(budget types.Amount) progress {
	more, failure := with(func(boot *controller) (bool, kernel.Failure) { return boot.advance(uint64(budget), host{}) })
	if failure.Failed {
		return cm.Err[progress](refusal(failure))
	}
	return cm.OK[progress](more)
}

func finished(failure kernel.Failure) unit {
	if failure.Failed {
		return cm.Err[unit](refusal(failure))
	}
	return cm.OK[unit](struct{}{})
}

func denied() unit {
	return finished(kernel.Rejected(kernel.Denied))
}

func deniedNamed() identified {
	return cm.Err[identified](refusal(kernel.Rejected(kernel.Denied)))
}

func init() {
	boot.Exports.Start = contracts.Serve5(start)
	boot.Exports.Shutdown = contracts.Serve1(shutdown)
	boot.Exports.Deliver = contracts.Serve2(deliver)
	kernelcontract.Exports.Run = contracts.Serve1(dispatchRun)
	kernelcontract.Exports.Grant = contracts.Serve1(func(types.Right) identified { return deniedNamed() })
	kernelcontract.Exports.Halt = contracts.Serve1(func(types.ID) unit { return denied() })
	kernelcontract.Exports.Initialize = contracts.Serve2(func(types.ID, types.ID) unit { return denied() })
	kernelcontract.Exports.Link = contracts.Serve4(func(types.ID, types.ID, types.Contract, types.ID) unit { return denied() })
	kernelcontract.Exports.Release = contracts.Serve1(func(types.ID) unit { return denied() })
	kernelcontract.Exports.Reserve = contracts.Serve3(func(types.Amount, types.ID, types.ID) identified { return deniedNamed() })
	kernelcontract.Exports.Revoke = contracts.Serve1(func(types.ID) unit { return denied() })
	kernelcontract.Exports.Unlink = contracts.Serve2(func(types.ID, types.ID) unit { return denied() })
}
