package adapters

import (
	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/display-manager/core"
	provided "topsinoty.com/os/share/contracts/provide/display-manager"
	"topsinoty.com/os/share/contracts/types"
)

func Export(manager *core.Manager) {
	provided.Exports.OpenDesktop = wire.Serve0(func() wire.Unit {
		return wire.Done(manager.OpenDesktop())
	})

	provided.Exports.Open = wire.Serve1(func(application types.ID) wire.Named[types.ID] {
		return wire.Identified[types.ID](manager.Open(string(application)))
	})

	provided.Exports.Place = wire.Serve5(func(
		height types.Amount,
		key types.ID,
		width types.Amount,
		x int32,
		y int32,
	) wire.Unit {
		return wire.Done(manager.Arrange(core.Place{
			Key:    string(key),
			X:      x,
			Y:      y,
			Width:  uint64(width),
			Height: uint64(height),
		}))
	})

	provided.Exports.Minimize = wire.Serve2(func(key types.ID, minimized bool) wire.Unit {
		return wire.Done(manager.Arrange(core.Minimize{Key: string(key), Minimized: minimized}))
	})

	provided.Exports.Focus = wire.Serve1(func(key types.ID) wire.Unit {
		return wire.Done(manager.Arrange(core.Focus{Key: string(key)}))
	})

	provided.Exports.Close = wire.Serve1(func(key types.ID) wire.Unit {
		return wire.Done(manager.Close(string(key)))
	})

	provided.Exports.Input = wire.Serve3(func(entered bool, key types.ID, text string) wire.Unit {
		return wire.Done(manager.Input(string(key), text, entered))
	})
}
