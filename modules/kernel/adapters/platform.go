package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/platform"
	"topsinoty.com/os/share/contracts/types"
)

type Platform struct{}

func (Platform) Now() (uint64, error) {
	tick, err := wire.Take(platform.Now())

	return uint64(tick), err
}

func (Platform) Prepare(profile string, image []byte) (string, error) {
	return wire.ID(platform.Prepare(cm.ToList(image), types.ID(profile)))
}

func (Platform) Enter(domain, thread, entry string, payload []byte) error {
	return transfer(domain, thread, cm.Some(types.ID(entry)), payload)
}

func (Platform) Answer(domain, thread string, outcome []byte) error {
	return transfer(domain, thread, cm.None[types.ID](), outcome)
}

func transfer(domain, thread string, entry cm.Option[types.ID], payload []byte) error {
	return wire.Ended(platform.Transfer(types.ID(domain), entry, cm.ToList(payload), types.ThreadID(thread)))
}

func (Platform) Dispatch(domain, thread string, budget uint64) (values.Dispatched, error) {
	found, err := wire.Take(platform.Dispatch(types.Amount(budget), types.ID(domain), types.ThreadID(thread)))

	return values.Dispatched{Cause: values.Cause(found.Cause), Code: found.ExitCode.Some()}, err
}

func (Platform) Trapped(domain, thread string) (values.Received, error) {
	found, err := wire.Take(platform.Receive(types.ID(domain), types.ThreadID(thread)))

	if err != nil {
		return values.Received{}, err
	}

	trapped := values.Received{
		Alias:     string(found.Alias.Value()),
		Operation: string(found.Operation.Value()),
		Payload:   found.Payload.Slice(),
	}

	return trapped, input.Validate.Struct(trapped)
}

func (Platform) Result(domain, thread string) ([]byte, error) {
	found, err := wire.Take(platform.Receive(types.ID(domain), types.ThreadID(thread)))

	return found.Payload.Slice(), err
}

func (Platform) Access(facility, operation string, payload []byte) ([]byte, error) {
	outcome, err := wire.Take(
		platform.Access(types.ID(facility), types.ID(operation), cm.ToList(payload)),
	)

	return outcome.Slice(), err
}

func (Platform) Discard(domain string) error {
	return wire.Ended(platform.Discard(types.ID(domain)))
}
