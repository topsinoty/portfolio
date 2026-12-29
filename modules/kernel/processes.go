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

func spawn(module types.ModuleID) spawned {
	started, thread, err := service.Spawn(string(module))

	return wire.Answer[spawned](
		process.SpawnOutput{Process: types.ProcessID(started), Thread: types.ThreadID(thread)},
		err,
	)
}

func inspect(target types.ID) inspected {
	state, err := service.Inspect(string(target))

	return wire.Answer[inspected](types.State(state), err)
}

func wait(target types.ProcessID) waited {
	ended, err := service.Wait(string(target))

	return wire.Answer[waited](
		process.WaitOutput{End: types.End(ended.End), Code: wire.Optional(ended.Code)},
		err,
	)
}

func init() {
	process.Exports.Spawn = contracts.Serve1(spawn)
	process.Exports.Inspect = contracts.Serve1(inspect)
	process.Exports.Wait = contracts.Serve1(wait)
	process.Exports.ForkThread = contracts.Serve2(func(entry types.ID, target types.ProcessID) wire.Named[types.ThreadID] {
		return wire.Identified[types.ThreadID](service.ForkThread(string(target), string(entry)))
	})

	process.Exports.Resume = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Done(service.Resume(string(target)))
	})

	process.Exports.Suspend = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Done(service.Suspend(string(target)))
	})

	process.Exports.Kill = contracts.Serve1(func(target types.ProcessID) wire.Unit {
		return wire.Done(service.Kill(string(target)))
	})

	process.Exports.Yield = contracts.Serve0(func() wire.Unit { return wire.Done(nil) })
	process.Exports.Origin = contracts.Serve0(func() origin {
		return wire.Answer[origin](process.OriginOutput{}, values.Missing)
	})
}
