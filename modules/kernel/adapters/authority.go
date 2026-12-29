package adapters

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/kernel/core"
	control "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/types"
)

func exportAuthority(kernel *core.Kernel) {
	control.Exports.Grant = contracts.Serve1(func(right types.Right) wire.Named[types.ID] {
		return wire.Identified[types.ID](inEpoch(kernel, func(epoch *core.Epoch) (string, error) {
			return epoch.Grant(values.Right{
				Action:  string(right.Action),
				Subject: string(right.Subject),
				Target:  string(right.Target),
			})
		}))
	})

	control.Exports.Revoke = contracts.Serve1(func(grant types.ID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Revoke(string(grant))
		}))
	})

	control.Exports.Reserve = contracts.Serve3(func(
		amount types.Amount,
		process types.ProcessID,
		resource types.ID,
	) wire.Named[types.ID] {
		return wire.Identified[types.ID](inEpoch(kernel, func(epoch *core.Epoch) (string, error) {
			return epoch.Reserve(string(process), string(resource), uint64(amount))
		}))
	})

	control.Exports.Release = contracts.Serve1(func(lease types.ID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Release(string(lease))
		}))
	})

	control.Exports.Link = contracts.Serve4(func(
		alias types.ID,
		consumer types.ProcessID,
		contract types.Contract,
		provider types.ID,
	) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Link(
				string(consumer),
				string(provider),
				string(alias),
				wire.FromContract(contract),
			)
		}))
	})

	control.Exports.Unlink = contracts.Serve2(func(alias types.ID, consumer types.ProcessID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Unlink(string(consumer), string(alias))
		}))
	})

	control.Exports.Retarget = contracts.Serve2(func(from types.ProcessID, to types.ID) wire.Unit {
		return wire.Done(duringEpoch(kernel, func(epoch *core.Epoch) error {
			return epoch.Retarget(string(from), string(to))
		}))
	})
}
