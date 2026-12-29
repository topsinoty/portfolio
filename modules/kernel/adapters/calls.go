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

type (
	taken    = cm.Result[control.OptionListU8Shape, cm.Option[cm.List[uint8]], types.Error]
	received = cm.Result[control.OptionAskedShape, cm.Option[control.Asked], types.Error]
)

func exportCalls(kernel *core.Kernel) {
	control.Exports.Invoke = contracts.Serve4(func(
		operation types.ID,
		payload cm.List[uint8],
		provider types.ProcessID,
		service types.ID,
	) wire.Named[types.ID] {
		return wire.Identified[types.ID](inEpoch(kernel, func(epoch *core.Epoch) (string, error) {
			return epoch.Invoke(string(provider), values.Request{
				Service:   string(service),
				Operation: string(operation),
				Payload:   payload.Slice(),
			})
		}))
	})

	control.Exports.Take = contracts.Serve1(func(call types.ID) taken {
		none := cm.None[cm.List[uint8]]()
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[taken](none, err)
		}

		if outcome, finished := epoch.Take(string(call)); finished {
			return wire.Answer[taken](cm.Some(cm.ToList(outcome)), nil)
		}

		return wire.Answer[taken](none, nil)
	})

	control.Exports.Abandon = contracts.Serve1(func(call types.ID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Abandon(string(call))
		}))
	})

	control.Exports.Receive = contracts.Serve0(func() received {
		none := cm.None[control.Asked]()
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[received](none, err)
		}

		asked, waiting := epoch.Receive()

		if !waiting {
			return wire.Answer[received](none, nil)
		}

		return wire.Answer[received](cm.Some(control.Asked{
			Call:      types.ID(asked.Call),
			Caller:    types.ProcessID(asked.Caller),
			Service:   types.ID(asked.Service),
			Operation: types.ID(asked.Operation),
			Payload:   cm.ToList(asked.Payload),
		}), nil)
	})

	control.Exports.Answer = contracts.Serve2(func(call types.ID, outcome cm.List[uint8]) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Answer(string(call), outcome.Slice())
		}))
	})

	control.Exports.Forward = contracts.Serve2(func(call types.ID, process types.ProcessID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Forward(string(call), string(process))
		}))
	})
}
