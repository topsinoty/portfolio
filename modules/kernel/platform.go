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

func optional(found cm.Option[types.ID]) string {
	if some := found.Some(); some != nil {
		return string(*some)
	}

	return ""
}

func (host) Prepare(profile string, image []byte) (string, values.Failure) {
	return wire.ID(platform.Prepare(cm.ToList(image), types.ID(profile)))
}

func (host) Dispatch(domain, thread string, budget uint64) (values.Dispatched, values.Failure) {
	result := platform.Dispatch(types.Amount(budget), types.ID(domain), types.ID(thread))

	if failure := result.Err(); failure != nil {
		return values.Dispatched{}, wire.Failed(failure)
	}

	found := result.OK()

	return values.Dispatched{Cause: values.Cause(found.Cause), Code: found.ExitCode.Some()}, values.Failure{}
}

func (host) Receive(domain, thread string) (values.Received, values.Failure) {
	result := platform.Receive(types.ID(domain), types.ID(thread))

	if failure := result.Err(); failure != nil {
		return values.Received{}, wire.Failed(failure)
	}

	found := result.OK()

	return values.Received{
		Alias:     optional(found.Alias),
		Operation: optional(found.Operation),
		Payload:   found.Payload.Slice(),
	}, values.Failure{}
}

func (host) Transfer(domain, thread, entry string, payload []byte) values.Failure {
	named := cm.None[types.ID]()

	if entry != "" {
		named = cm.Some(types.ID(entry))
	}

	result := platform.Transfer(types.ID(domain), named, cm.ToList(payload), types.ID(thread))

	return wire.Failed(result.Err())
}

func (host) Interrupt(domain string) values.Failure {
	result := platform.Interrupt(types.ID(domain))

	return wire.Failed(result.Err())
}

func (host) Discard(domain string) values.Failure {
	result := platform.Discard(types.ID(domain))

	return wire.Failed(result.Err())
}

func (host) Now() (uint64, values.Failure) {
	result := platform.Now()

	if failure := result.Err(); failure != nil {
		return 0, wire.Failed(failure)
	}

	return uint64(*result.OK()), values.Failure{}
}

func (host) Access(facility, operation string, payload []byte) ([]byte, values.Failure) {
	result := platform.Access(types.ID(facility), types.ID(operation), cm.ToList(payload))

	if failure := result.Err(); failure != nil {
		return []byte{}, wire.Failed(failure)
	}

	return result.OK().Slice(), values.Failure{}
}
