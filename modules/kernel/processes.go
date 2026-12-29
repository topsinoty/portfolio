//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/provide/process"
	"topsinoty.com/os/share/contracts/types"
)

type (
	spawned   = cm.Result[process.SpawnOutputShape, process.SpawnOutput, types.Error]
	inspected = cm.Result[process.ErrorShape, types.State, types.Error]
	waited    = cm.Result[process.WaitOutputShape, process.WaitOutput, types.Error]
	origin    = cm.Result[process.OriginOutputShape, process.OriginOutput, types.Error]
)

func spawn(module types.ID) spawned {
	started, thread, failure := service.Spawn(string(module))

	if failure.Failed {
		return cm.Err[spawned](wire.Refusal(failure))
	}

	return cm.OK[spawned](process.SpawnOutput{Process: types.ID(started), Thread: types.ID(thread)})
}

func inspect(target types.ID) inspected {
	state, failure := service.Inspect(string(target))

	if failure.Failed {
		return cm.Err[inspected](wire.Refusal(failure))
	}

	return cm.OK[inspected](types.State(state))
}

func wait(target types.ID) waited {
	ended, failure := service.Wait(string(target))

	if failure.Failed {
		return cm.Err[waited](wire.Refusal(failure))
	}

	code := cm.None[int32]()

	if ended.Code != nil {
		code = cm.Some(*ended.Code)
	}

	return cm.OK[waited](process.WaitOutput{End: types.End(ended.End), Code: code})
}

func init() {
	process.Exports.Spawn = contracts.Serve1(spawn)
	process.Exports.Inspect = contracts.Serve1(inspect)
	process.Exports.Wait = contracts.Serve1(wait)
	process.Exports.ForkThread = contracts.Serve2(func(entry, target types.ID) wire.Named {
		return wire.Identified(service.ForkThread(string(target), string(entry)))
	})

	process.Exports.Resume = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Finished(service.Resume(string(target)))
	})

	process.Exports.Suspend = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Finished(service.Suspend(string(target)))
	})

	process.Exports.Kill = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Finished(service.Kill(string(target)))
	})

	process.Exports.Yield = contracts.Serve0(func() wire.Unit { return wire.Finished(values.Failure{}) })
	process.Exports.Origin = contracts.Serve0(func() origin {
		return cm.Err[origin](wire.Refusal(values.Rejected(values.Missing)))
	})
}
