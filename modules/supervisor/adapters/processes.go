package adapters

import (
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/supervisor/core"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

type Processes struct{}

func (Processes) Caller() (core.Caller, error) {
	origin, err := wire.Take(process.Origin())

	return core.Caller{Process: string(origin.Process), Tick: uint64(origin.Tick)}, err
}

func (Processes) State(target string) (values.State, error) {
	state, err := wire.Take(process.Inspect(types.ID(target)))

	return values.State(state), err
}

func (Processes) Suspend(target string) error {
	return wire.Ended(process.Suspend(types.ID(target)))
}

func (Processes) Kill(target string) error {
	return wire.Ended(process.Kill(types.ProcessID(target)))
}

func (Processes) ConfirmEnd(target string) (values.End, error) {
	waited, err := wire.Take(process.Wait(types.ProcessID(target)))

	return values.End(waited.End), err
}
