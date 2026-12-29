//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/kernel"
	"topsinoty.com/os/share/contracts/call/platform"
	"topsinoty.com/os/share/contracts/types"
)

type host struct{}

func (host) Probe() (values.Probed, error) {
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

func (host) Now() (uint64, error) {
	tick, err := wire.Take(platform.Now())

	return uint64(tick), err
}

func (host) Initialize(epoch, policy string, capacity values.Capacity) error {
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

func (host) Halt(epoch string) error {
	return wire.Ended(kernel.Halt(types.ID(epoch)))
}

func (host) Run(budget uint64) (bool, error) {
	return wire.Take(kernel.Run(types.Amount(budget)))
}

func (host) Invoke(provider string, request values.Request) (string, error) {
	return wire.ID(kernel.Invoke(
		types.ID(request.Operation),
		cm.ToList(request.Payload),
		types.ProcessID(provider),
		types.ID(request.Service),
	))
}

func (host) Take(call string) ([]byte, bool, error) {
	taken, err := wire.Take(kernel.Take(types.ID(call)))
	outcome := taken.Value()

	return outcome.Slice(), !taken.None(), err
}

func (host) Abandon(call string) error {
	return wire.Ended(kernel.Abandon(types.ID(call)))
}

func (host) Receive() (values.Asked, bool, error) {
	waiting, err := wire.Take(kernel.Receive())
	found := waiting.Value()

	request := values.Request{
		Service:   string(found.Service),
		Operation: string(found.Operation),
		Payload:   found.Payload.Slice(),
	}

	return values.Asked{Call: string(found.Call), Request: request}, !waiting.None(), err
}

func (host) Answer(call string, outcome []byte) error {
	return wire.Ended(kernel.Answer(types.ID(call), cm.ToList(outcome)))
}
