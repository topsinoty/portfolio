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

func (host) Prepare(profile string, image []byte) (string, error) {
	return wire.ID(platform.Prepare(cm.ToList(image), types.ID(profile)))
}

func (host) Dispatch(domain, thread string, budget uint64) (values.Dispatched, error) {
	found, err := wire.Take(platform.Dispatch(types.Amount(budget), types.ID(domain), types.ThreadID(thread)))

	return values.Dispatched{Cause: values.Cause(found.Cause), Code: found.ExitCode.Some()}, err
}

func (host) Receive(domain, thread string) (values.Received, error) {
	found, err := wire.Take(platform.Receive(types.ID(domain), types.ThreadID(thread)))

	return values.Received{
		Alias:     string(found.Alias.Value()),
		Operation: string(found.Operation.Value()),
		Payload:   found.Payload.Slice(),
	}, err
}

func (host) Transfer(domain, thread, entry string, payload []byte) error {
	named := cm.None[types.ID]()

	if entry != "" {
		named = cm.Some(types.ID(entry))
	}

	return wire.Ended(platform.Transfer(types.ID(domain), named, cm.ToList(payload), types.ThreadID(thread)))
}

func (host) Interrupt(domain string) error {
	return wire.Ended(platform.Interrupt(types.ID(domain)))
}

func (host) Discard(domain string) error {
	return wire.Ended(platform.Discard(types.ID(domain)))
}

func (host) Now() (uint64, error) {
	tick, err := wire.Take(platform.Now())

	return uint64(tick), err
}

func (host) Access(facility, operation string, payload []byte) ([]byte, error) {
	output, err := wire.Take(
		platform.Access(types.ID(facility), types.ID(operation), cm.ToList(payload)),
	)

	return output.Slice(), err
}
