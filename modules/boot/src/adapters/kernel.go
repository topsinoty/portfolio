package adapters

import (
	"go.bytecodealliance.org/cm"

	"github.com/topsinoty/topsi-lib/go/types"
	"github.com/topsinoty/topsi-lib/go/wire"
	"topsinoty.com/modules/boot/modules/bindings/kernel"
	"topsinoty.com/modules/boot/src/core"
)

type Kernel struct{}

func (Kernel) Initialize(handover core.Handover) error {
	capacity := handover.Capacity

	return wire.Ended(kernel.Initialize(kernel.Epoch{
		Arguments: types.Arguments(cm.ToList(handover.Arguments)),
		Capacity: kernel.Capacity{
			Limits:           wire.ToLimits(capacity.Limits),
			MemoryBytes:      types.Amount(capacity.MemoryBytes),
			Threads:          types.Amount(capacity.Threads),
			OutstandingCalls: types.Amount(capacity.OutstandingCalls),
			Leases:           types.Amount(capacity.Leases),
			ControlThreads:   types.Amount(capacity.ControlThreads),
			Queue:            types.Amount(capacity.Queue),
			MaxPayloadBytes:  types.Amount(capacity.MaxPayloadBytes),
			Budget:           types.Amount(capacity.Budget),
		},
		ID:    types.ID(handover.Epoch),
		Init:  types.ID(handover.Init),
		Seeds: kernel.Seeds(cm.ToList(wire.Each(handover.Seeds, toSeed))),
	}))
}

func toSeed(seed core.Seed) kernel.Seed {
	return kernel.Seed{
		Image: kernel.Image{
			Bundles:  kernel.Bundles(cm.ToList(wire.Each(seed.Bundles, cm.ToList[[]byte]))),
			Contents: cm.ToList(seed.Image),
			Profile:  types.ID(seed.Profile),
		},
		Limits: wire.ToLimits(seed.Limits),
		Module: types.ID(seed.Module),
		Needs:  wire.ToNeeds(seed.Needs),
		Serves: wire.Ids(seed.Serves),
	}
}
