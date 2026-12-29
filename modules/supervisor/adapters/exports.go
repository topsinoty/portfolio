package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/values"
	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/supervisor/core"
	provided "topsinoty.com/os/share/contracts/provide/supervisor"
	"topsinoty.com/os/share/contracts/types"
)

func Export(supervisor *core.Supervisor) {
	provided.Exports.Watch = wire.Serve3(
		func(interval types.Amount, target types.ProcessID, role cm.Option[types.Contract]) wire.Named[types.ID] {
			return wire.Identified[types.ID](
				supervisor.Watch(string(target), uint64(interval), servedRole(role)),
			)
		},
	)

	provided.Exports.Progress = wire.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(supervisor.Progress(string(id)))
	})

	provided.Exports.Unwatch = wire.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(supervisor.Unwatch(string(id)))
	})

	provided.Exports.Investigate = wire.Serve0(func() wire.Unit {
		return wire.Done(supervisor.Investigate())
	})
}

func servedRole(given cm.Option[types.Contract]) *values.Contract {
	contract := given.Some()

	if contract == nil {
		return nil
	}

	role := wire.FromContract(*contract)

	return &role
}
