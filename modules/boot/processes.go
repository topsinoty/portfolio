//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/kernel"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

func (host) Stage(staged values.Staged) values.Failure {
	return wire.Ended(kernel.Stage(
		cm.ToList(staged.Image),
		wire.ToLimits(staged.Limits),
		types.ID(staged.Module),
		wire.ToNeeds(staged.Needs),
		types.ID(staged.Profile),
		wire.Ids(staged.Roles),
	))
}

func (host) Spawn(module string) (started, thread string, failure values.Failure) {
	spawned, failure := wire.Got(process.Spawn(types.ID(module)))

	return string(spawned.Process), string(spawned.Thread), failure
}

func (host) Grant(right values.Right) (string, values.Failure) {
	return wire.ID(kernel.Grant(types.Right{
		Action:  types.ID(right.Action),
		Subject: types.ID(right.Subject),
		Target:  types.ID(right.Target),
	}))
}

func (host) Link(consumer, provider, alias string, contract values.Contract) values.Failure {
	return wire.Ended(
		kernel.Link(types.ID(alias), types.ID(consumer), wire.ToContract(contract), types.ID(provider)),
	)
}

func (host) Retarget(from, to string) values.Failure {
	return wire.Ended(kernel.Retarget(types.ID(from), types.ID(to)))
}

func (host) Forward(call, target string) values.Failure {
	return wire.Ended(kernel.Forward(types.ID(call), types.ID(target)))
}

func (host) Resume(target string) values.Failure {
	return wire.Ended(process.Resume(types.ID(target)))
}

func (host) Suspend(target string) values.Failure {
	return wire.Ended(process.Suspend(types.ID(target)))
}

func (host) Kill(target string) values.Failure {
	return wire.Ended(process.Kill(types.ID(target)))
}

func (host) Inspect(target string) (values.State, values.Failure) {
	state, failure := wire.Got(process.Inspect(types.ID(target)))

	if failure.Failed {
		return values.Terminated, failure
	}

	return values.State(state), values.Failure{}
}

func (host) Wait(target string) (values.Ended, values.Failure) {
	waited, failure := wire.Got(process.Wait(types.ID(target)))

	return values.Ended{End: values.End(waited.End), Code: waited.Code.Some()}, failure
}
