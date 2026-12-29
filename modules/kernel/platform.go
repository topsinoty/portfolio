//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/platform"
	"topsinoty.com/os/share/contracts/types"
)

type host struct{}

func (host) Prepare(profile string, image []byte) (string, values.Failure) {
	return wire.ID(platform.Prepare(cm.ToList(image), types.ID(profile)))
}

func (host) Dispatch(domain, thread string, budget uint64) (values.Dispatched, values.Failure) {
	found, failure := wire.Got(platform.Dispatch(types.Amount(budget), types.ID(domain), types.ID(thread)))

	return values.Dispatched{Cause: values.Cause(found.Cause), Code: found.ExitCode.Some()}, failure
}

func (host) Receive(domain, thread string) (values.Received, values.Failure) {
	found, failure := wire.Got(platform.Receive(types.ID(domain), types.ID(thread)))

	return values.Received{
		Alias:     string(found.Alias.Value()),
		Operation: string(found.Operation.Value()),
		Payload:   found.Payload.Slice(),
	}, failure
}

func (host) Transfer(domain, thread, entry string, payload []byte) values.Failure {
	named := cm.None[types.ID]()

	if entry != "" {
		named = cm.Some(types.ID(entry))
	}

	return wire.Ended(platform.Transfer(types.ID(domain), named, cm.ToList(payload), types.ID(thread)))
}

func (host) Interrupt(domain string) values.Failure {
	return wire.Ended(platform.Interrupt(types.ID(domain)))
}

func (host) Discard(domain string) values.Failure {
	return wire.Ended(platform.Discard(types.ID(domain)))
}

func (host) Now() (uint64, values.Failure) {
	tick, failure := wire.Got(platform.Now())

	return uint64(tick), failure
}

func (host) Access(facility, operation string, payload []byte) ([]byte, values.Failure) {
	output, failure := wire.Got(
		platform.Access(types.ID(facility), types.ID(operation), cm.ToList(payload)),
	)

	return output.Slice(), failure
}
