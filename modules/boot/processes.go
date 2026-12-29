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

func (host) Stage(staged values.Staged) error {
	return wire.Ended(kernel.Stage(
		cm.ToList(staged.Image),
		wire.ToLimits(staged.Limits),
		types.ModuleID(staged.Module),
		wire.ToNeeds(staged.Needs),
		types.ID(staged.Profile),
		wire.Ids(staged.Roles),
	))
}

func (host) Spawn(module string) (started, thread string, err error) {
	spawned, err := wire.Take(process.Spawn(types.ModuleID(module)))

	return string(spawned.Process), string(spawned.Thread), err
}

func (host) Grant(right values.Right) (string, error) {
	return wire.ID(kernel.Grant(types.Right{
		Action:  types.ID(right.Action),
		Subject: types.ProcessID(right.Subject),
		Target:  types.ID(right.Target),
	}))
}

func (host) Link(consumer, provider, alias string, contract values.Contract) error {
	return wire.Ended(
		kernel.Link(types.ID(alias), types.ProcessID(consumer), wire.ToContract(contract), types.ID(provider)),
	)
}

func (host) Retarget(from, to string) error {
	return wire.Ended(kernel.Retarget(types.ProcessID(from), types.ID(to)))
}

func (host) Forward(call, target string) error {
	return wire.Ended(kernel.Forward(types.ID(call), types.ProcessID(target)))
}

func (host) Resume(target string) error {
	return wire.Ended(process.Resume(types.ID(target)))
}

func (host) Suspend(target string) error {
	return wire.Ended(process.Suspend(types.ID(target)))
}

func (host) Kill(target string) error {
	return wire.Ended(process.Kill(types.ProcessID(target)))
}

func (host) Inspect(target string) (values.State, error) {
	state, err := wire.Take(process.Inspect(types.ID(target)))

	if err != nil {
		return values.Terminated, err
	}

	return values.State(state), nil
}

func (host) Wait(target string) (values.Ended, error) {
	waited, err := wire.Take(process.Wait(types.ProcessID(target)))

	return values.Ended{End: values.End(waited.End), Code: waited.Code.Some()}, err
}
