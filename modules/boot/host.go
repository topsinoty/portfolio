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
	result := platform.Probe()

	if failure := result.Err(); failure != nil {
		return values.Probed{}, wire.Failed(failure)
	}

	found := result.OK()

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
	}, values.Failure{}
}

func (host) Now() (uint64, values.Failure) {
	result := platform.Now()

	if failure := result.Err(); failure != nil {
		return 0, wire.Failed(failure)
	}

	return uint64(*result.OK()), values.Failure{}
}

func finished(result wire.Unit) values.Failure {
	return wire.Failed(result.Err())
}

func (host) Initialize(epoch, policy string, capacity values.Capacity) values.Failure {
	return finished(kernel.Initialize(kernel.Capacity{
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
	return finished(kernel.Halt(types.ID(epoch)))
}

func (host) Run(budget uint64) (bool, values.Failure) {
	result := kernel.Run(types.Amount(budget))

	if failure := result.Err(); failure != nil {
		return false, wire.Failed(failure)
	}

	return *result.OK(), values.Failure{}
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
	result := kernel.Take(types.ID(call))

	if failure := result.Err(); failure != nil {
		return []byte{}, false, wire.Failed(failure)
	}

	if outcome := result.OK().Some(); outcome != nil {
		return outcome.Slice(), true, values.Failure{}
	}

	return []byte{}, false, values.Failure{}
}

func (host) Abandon(call string) values.Failure {
	return finished(kernel.Abandon(types.ID(call)))
}

func (host) Receive() (values.Asked, bool, values.Failure) {
	result := kernel.Receive()

	if failure := result.Err(); failure != nil {
		return values.Asked{}, false, wire.Failed(failure)
	}

	found := result.OK().Some()

	if found == nil {
		return values.Asked{}, false, values.Failure{}
	}

	request := values.Request{
		Service:   string(found.Service),
		Operation: string(found.Operation),
		Payload:   found.Payload.Slice(),
	}

	return values.Asked{Call: string(found.Call), Request: request}, true, values.Failure{}
}

func (host) Answer(call string, outcome []byte) values.Failure {
	return finished(kernel.Answer(types.ID(call), cm.ToList(outcome)))
}
