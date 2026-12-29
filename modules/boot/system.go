package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/kernel"
	"topsinoty.com/os/share/contracts/call/platform"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

type system struct{}

func (system) Probe() (values.Probed, error) {
	found, err := wire.Take(platform.Probe())

	return values.Probed{
		Profiles:   wire.Names(found.Profiles),
		Facilities: wire.Names(found.Facilities),
		Bounds: values.Bounds{
			InterruptTicks:  uint64(found.Bounds.InterruptTicks),
			Limits:          wire.FromLimits(found.Bounds.Limits),
			MaxPayloadBytes: wire.Counted(found.Bounds.MaxPayloadBytes),
			TicksPerSecond:  uint64(found.Bounds.TicksPerSecond),
			TransitionTicks: uint64(found.Bounds.TransitionTicks),
		},
	}, err
}

func (system) Now() (uint64, error) {
	tick, err := wire.Take(platform.Now())

	return uint64(tick), err
}

func (system) Initialize(epoch, policy string, capacity values.Capacity) error {
	return wire.Ended(kernel.Initialize(kernel.Capacity{
		Limits:           wire.ToLimits(capacity.Limits),
		MemoryBytes:      types.Amount(capacity.MemoryBytes),
		Threads:          types.Amount(capacity.Threads),
		OutstandingCalls: types.Amount(capacity.OutstandingCalls),
		Leases:           types.Amount(capacity.Leases),
		ControlThreads:   types.Amount(capacity.ControlThreads),
		Queue:            types.Amount(capacity.Queue),
		MaxPayloadBytes:  types.Amount(capacity.MaxPayloadBytes),
		Budget:           types.Amount(capacity.Budget),
	}, types.ID(epoch), types.ID(policy)))
}

func (system) Halt(epoch string) error {
	return wire.Ended(kernel.Halt(types.ID(epoch)))
}

func (system) Run(budget uint64) (bool, error) {
	return wire.Take(kernel.Run(types.Amount(budget)))
}

func (system) Stage(staged values.Staged) error {
	return wire.Ended(kernel.Stage(
		cm.ToList(staged.Image),
		wire.ToLimits(staged.Limits),
		types.ModuleID(staged.Module),
		wire.ToNeeds(staged.Needs),
		types.ID(staged.Profile),
		wire.Ids(staged.Roles),
	))
}

func (system) Grant(right values.Right) (string, error) {
	return wire.ID(kernel.Grant(types.Right{
		Action:  types.ID(right.Action),
		Subject: types.ProcessID(right.Subject),
		Target:  types.ID(right.Target),
	}))
}

func (system) Link(consumer, provider, alias string, contract values.Contract) error {
	return wire.Ended(
		kernel.Link(types.ID(alias), types.ProcessID(consumer), wire.ToContract(contract), types.ID(provider)),
	)
}

func (system) Retarget(from, to string) error {
	return wire.Ended(kernel.Retarget(types.ProcessID(from), types.ID(to)))
}

func (system) Invoke(provider string, request values.Request) (string, error) {
	return wire.ID(kernel.Invoke(
		types.ID(request.Operation),
		cm.ToList(request.Payload),
		types.ProcessID(provider),
		types.ID(request.Service),
	))
}

func (system) Take(call string) ([]byte, bool, error) {
	taken, err := wire.Take(kernel.Take(types.ID(call)))
	outcome := taken.Value()

	return outcome.Slice(), !taken.None(), err
}

func (system) Abandon(call string) error {
	return wire.Ended(kernel.Abandon(types.ID(call)))
}

func (system) Receive() (values.Asked, bool, error) {
	waiting, err := wire.Take(kernel.Receive())
	found := waiting.Value()

	request := values.Request{
		Service:   string(found.Service),
		Operation: string(found.Operation),
		Payload:   found.Payload.Slice(),
	}

	return values.Asked{
		Call:    string(found.Call),
		Caller:  string(found.Caller),
		Request: request,
	}, !waiting.None(), err
}

func (system) Answer(call string, outcome []byte) error {
	return wire.Ended(kernel.Answer(types.ID(call), cm.ToList(outcome)))
}

func (system) Forward(call, target string) error {
	return wire.Ended(kernel.Forward(types.ID(call), types.ProcessID(target)))
}

func (system) Spawn(module string) (started, thread string, err error) {
	spawned, err := wire.Take(process.Spawn(types.ModuleID(module)))

	return string(spawned.Process), string(spawned.Thread), err
}

func (system) Inspect(target string) (values.State, error) {
	state, err := wire.Take(process.Inspect(types.ID(target)))

	if err != nil {
		return values.Terminated, err
	}

	return values.State(state), nil
}

func (system) Resume(target string) error {
	return wire.Ended(process.Resume(types.ID(target)))
}

func (system) Suspend(target string) error {
	return wire.Ended(process.Suspend(types.ID(target)))
}

func (system) Wait(target string) (values.Ended, error) {
	waited, err := wire.Take(process.Wait(types.ProcessID(target)))

	return values.Ended{End: values.End(waited.End), Code: waited.Code.Some()}, err
}

func (system) Kill(target string) error {
	return wire.Ended(process.Kill(types.ProcessID(target)))
}
