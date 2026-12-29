package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/kernel/core"
	control "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/types"
)

type progress = cm.Result[control.ErrorShape, bool, types.Error]

func ExportKernel(kernel *core.Kernel) {
	control.Exports.Initialize = wire.Serve3(func(
		capacity control.Capacity,
		epoch types.ID,
		_ types.ID,
	) wire.Unit {
		return wire.Done(kernel.Initialize(string(epoch), fromCapacity(capacity)))
	})

	control.Exports.Halt = wire.Serve1(func(epoch types.ID) wire.Unit {
		return wire.Done(kernel.Halt(string(epoch)))
	})

	control.Exports.Run = wire.Serve1(func(budget types.Amount) progress {
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[progress](false, err)
		}

		working, err := epoch.Run(uint64(budget))

		return wire.Answer[progress](working, err)
	})

	control.Exports.Stage = wire.Serve6(func(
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

		epoch.Stage(core.Staged{
			Module:  string(module),
			Profile: string(profile),
			Image:   image.Slice(),
			Limits:  fromLimits(limits),
			Needs:   wire.Each(needs.Slice(), fromNeed),
			Roles:   wire.Names(roles),
		})

		return wire.Done(nil)
	})

	exportAuthority(kernel)
	exportCalls(kernel)
}

func fromCapacity(given control.Capacity) core.Capacity {
	return core.Capacity{
		Limits:           fromLimits(given.Limits),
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

func fromLimits(given types.Limits) core.Limits {
	return core.Limits{
		MemoryBytes:      uint64(given.MemoryBytes),
		Threads:          wire.Counted(given.Threads),
		OutstandingCalls: wire.Counted(given.OutstandingCalls),
	}
}

func fromNeed(given types.Need) core.Need {
	return core.Need{Target: string(given.Target), Action: string(given.Action)}
}
