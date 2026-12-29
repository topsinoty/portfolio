package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/kernel/core"
	control "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/types"
)

type progress = cm.Result[control.ErrorShape, bool, types.Error]

func ExportKernel(kernel *core.Kernel) {
	control.Exports.Initialize = contracts.Serve3(func(
		capacity control.Capacity,
		epoch types.ID,
		_ types.ID,
	) wire.Unit {
		return wire.Done(kernel.Initialize(string(epoch), fromCapacity(capacity)))
	})

	control.Exports.Halt = contracts.Serve1(func(epoch types.ID) wire.Unit {
		return wire.Done(kernel.Halt(string(epoch)))
	})

	control.Exports.Run = contracts.Serve1(func(budget types.Amount) progress {
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[progress](false, err)
		}

		working, err := epoch.Run(uint64(budget))

		return wire.Answer[progress](working, err)
	})

	control.Exports.Stage = contracts.Serve6(func(
		image cm.List[uint8],
		limits types.Limits,
		module types.ModuleID,
		needs types.Needs,
		profile types.ID,
		roles types.Ids,
	) wire.Unit {
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Done(err)
		}

		epoch.Stage(values.Staged{
			Module:  string(module),
			Profile: string(profile),
			Image:   image.Slice(),
			Limits:  wire.FromLimits(limits),
			Needs:   wire.FromNeeds(needs),
			Roles:   wire.Names(roles),
		})

		return wire.Done(nil)
	})

	exportAuthority(kernel)
	exportCalls(kernel)
}

func fromCapacity(given control.Capacity) values.Capacity {
	return values.Capacity{
		Limits:           wire.FromLimits(given.Limits),
		MemoryBytes:      uint64(given.MemoryBytes),
		Threads:          wire.Counted(given.Threads),
		OutstandingCalls: wire.Counted(given.OutstandingCalls),
		Leases:           wire.Counted(given.Leases),
		ControlThreads:   wire.Counted(given.ControlThreads),
		Queue:            wire.Counted(given.Queue),
		MaxPayloadBytes:  wire.Counted(given.MaxPayloadBytes),
		Budget:           uint64(given.Budget),
	}
}
