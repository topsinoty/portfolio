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
	return finished(kernel.Stage(
		cm.ToList(staged.Image),
		wire.ToLimits(staged.Limits),
		types.ID(staged.Module),
		wire.ToNeeds(staged.Needs),
		types.ID(staged.Profile),
		wire.Ids(staged.Roles),
	))
}

func (host) Spawn(module string) (started, thread string, failure values.Failure) {
	result := process.Spawn(types.ID(module))

	if refused := result.Err(); refused != nil {
		return "", "", wire.Failed(refused)
	}

	return string(result.OK().Process), string(result.OK().Thread), values.Failure{}
}

func (host) Grant(right values.Right) (string, values.Failure) {
	return wire.ID(kernel.Grant(types.Right{
		Action:  types.ID(right.Action),
		Subject: types.ID(right.Subject),
		Target:  types.ID(right.Target),
	}))
}

func (host) Link(consumer, provider, alias string, contract values.Contract) values.Failure {
	return finished(
		kernel.Link(types.ID(alias), types.ID(consumer), wire.ToContract(contract), types.ID(provider)),
	)
}

func (host) Retarget(from, to string) values.Failure {
	return finished(kernel.Retarget(types.ID(from), types.ID(to)))
}

func (host) Forward(call, target string) values.Failure {
	return finished(kernel.Forward(types.ID(call), types.ID(target)))
}

func (host) Resume(target string) values.Failure {
	return finished(process.Resume(types.ID(target)))
}

func (host) Suspend(target string) values.Failure {
	return finished(process.Suspend(types.ID(target)))
}

func (host) Kill(target string) values.Failure {
	return finished(process.Kill(types.ID(target)))
}

func (host) Inspect(target string) (values.State, values.Failure) {
	result := process.Inspect(types.ID(target))

	if failure := result.Err(); failure != nil {
		return values.Terminated, wire.Failed(failure)
	}

	return values.State(*result.OK()), values.Failure{}
}

func (host) Wait(target string) (values.Ended, values.Failure) {
	result := process.Wait(types.ID(target))

	if failure := result.Err(); failure != nil {
		return values.Ended{}, wire.Failed(failure)
	}

	return values.Ended{End: values.End(result.OK().End), Code: result.OK().Code.Some()}, values.Failure{}
}
