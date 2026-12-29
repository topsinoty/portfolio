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

func (host) Probe() (values.Probed, values.Failure) {
	found, failure := wire.Got(platform.Probe())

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
	}, failure
}

func (host) Now() (uint64, values.Failure) {
	tick, failure := wire.Got(platform.Now())

	return uint64(tick), failure
}

func (host) Initialize(epoch, policy string, capacity values.Capacity) values.Failure {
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

func (host) Halt(epoch string) values.Failure {
	return wire.Ended(kernel.Halt(types.ID(epoch)))
}

func (host) Run(budget uint64) (bool, values.Failure) {
	return wire.Got(kernel.Run(types.Amount(budget)))
}

func (host) Invoke(provider string, request values.Request) (string, values.Failure) {
	return wire.ID(kernel.Invoke(
		types.ID(request.Operation),
		cm.ToList(request.Payload),
		types.ID(provider),
		types.ID(request.Service),
	))
}

func (host) Take(call string) ([]byte, bool, values.Failure) {
	taken, failure := wire.Got(kernel.Take(types.ID(call)))
	outcome := taken.Value()

	return outcome.Slice(), !taken.None(), failure
}

func (host) Abandon(call string) values.Failure {
	return wire.Ended(kernel.Abandon(types.ID(call)))
}

func (host) Receive() (values.Asked, bool, values.Failure) {
	waiting, failure := wire.Got(kernel.Receive())
	found := waiting.Value()

	request := values.Request{
		Service:   string(found.Service),
		Operation: string(found.Operation),
		Payload:   found.Payload.Slice(),
	}

	return values.Asked{Call: string(found.Call), Request: request}, !waiting.None(), failure
}

func (host) Answer(call string, outcome []byte) values.Failure {
	return wire.Ended(kernel.Answer(types.ID(call), cm.ToList(outcome)))
}
