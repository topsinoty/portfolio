package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/kernel/core"
	provided "topsinoty.com/os/share/contracts/provide/process"
	"topsinoty.com/os/share/contracts/types"
)

type (
	spawned   = cm.Result[provided.SpawnOutputShape, provided.SpawnOutput, types.Error]
	inspected = cm.Result[provided.ErrorShape, provided.State, types.Error]
	waited    = cm.Result[provided.WaitOutputShape, provided.WaitOutput, types.Error]
	stamped   = cm.Result[provided.OriginOutputShape, provided.OriginOutput, types.Error]
)

func ExportProcess(kernel *core.Kernel) {
	provided.Exports.Spawn = contracts.Serve1(func(module types.ModuleID) spawned {
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[spawned](provided.SpawnOutput{}, err)
		}

		process, thread, err := epoch.Spawn(string(module))
		output := provided.SpawnOutput{Process: types.ProcessID(process), Thread: types.ThreadID(thread)}

		return wire.Answer[spawned](output, err)
	})

	provided.Exports.ForkThread = contracts.Serve2(func(
		entry types.ID,
		process types.ProcessID,
	) wire.Named[types.ThreadID] {
		return wire.Identified[types.ThreadID](inEpoch(kernel, func(epoch *core.Epoch) (string, error) {
			return epoch.ForkThread(string(process), string(entry))
		}))
	})

	provided.Exports.Resume = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Resume(string(target))
		}))
	})

	provided.Exports.Suspend = contracts.Serve1(func(target types.ID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Suspend(string(target))
		}))
	})

	provided.Exports.Yield = contracts.Serve0(func() wire.Unit {
		return wire.Done(nil)
	})

	provided.Exports.Wait = contracts.Serve1(func(process types.ProcessID) waited {
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[waited](provided.WaitOutput{}, err)
		}

		ended, err := epoch.Wait(string(process))
		output := provided.WaitOutput{End: provided.End(ended.End), Code: wire.Optional(ended.Code)}

		return wire.Answer[waited](output, err)
	})

	provided.Exports.Inspect = contracts.Serve1(func(target types.ID) inspected {
		epoch, err := kernel.LiveEpoch()

		if err != nil {
			return wire.Answer[inspected](provided.State(core.Terminated), err)
		}

		state, err := epoch.Inspect(string(target))

		return wire.Answer[inspected](provided.State(state), err)
	})

	provided.Exports.Kill = contracts.Serve1(func(process types.ProcessID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Kill(string(process))
		}))
	})

	provided.Exports.Origin = contracts.Serve0(func() stamped {
		return wire.Answer[stamped](provided.OriginOutput{}, values.Missing)
	})
}
