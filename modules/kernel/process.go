package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/provide/process"
	"topsinoty.com/os/share/contracts/types"
)

type (
	spawned   = cm.Result[process.SpawnOutputShape, process.SpawnOutput, types.Error]
	inspected = cm.Result[process.ErrorShape, types.State, types.Error]
	waited    = cm.Result[process.WaitOutputShape, process.WaitOutput, types.Error]
	stamped   = cm.Result[process.OriginOutputShape, process.OriginOutput, types.Error]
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

func forkThread(entry types.ID, target types.ProcessID) wire.Named[types.ThreadID] {
	return wire.Identified[types.ThreadID](service.ForkThread(string(target), string(entry)))
}

func resume(target types.ID) wire.Unit {
	return wire.Done(service.Resume(string(target)))
}

func suspend(target types.ID) wire.Unit {
	return wire.Done(service.Suspend(string(target)))
}

func kill(target types.ProcessID) wire.Unit {
	return wire.Done(service.Kill(string(target)))
}

func yield() wire.Unit {
	return wire.Done(nil)
}

func origin() stamped {
	return wire.Answer[stamped](process.OriginOutput{}, values.Missing)
}
