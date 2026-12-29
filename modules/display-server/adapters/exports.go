package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/os/share/contracts/provide/display"
	"topsinoty.com/os/share/contracts/provide/session"
	"topsinoty.com/os/share/contracts/types"
)

type (
	recallResult  = cm.Result[display.OptionSurfaceShape, cm.Option[types.Surface], types.Error]
	restoreResult = cm.Result[session.OptionSnapshotShape, cm.Option[session.Snapshot], types.Error]
)

func Export(server *core.DisplayServer) {
	session.Exports.Save = contracts.Serve1(func(snapshot session.Snapshot) wire.Named[types.ID] {
		arrangement, serving := fromSnapshot(snapshot)

		return wire.Identified[types.ID](server.Save(snapshot.Revision, arrangement, serving))
	})

	session.Exports.Restore = contracts.Serve0(func() restoreResult {
		restored, found, err := server.Restore()

		return wire.Answer[restoreResult](toSnapshot(restored, found), err)
	})

	display.Exports.Draw = contracts.Serve1(func(surface types.Surface) wire.Unit {
		return wire.Done(server.Draw(fromSurface(surface)))
	})

	display.Exports.Recall = contracts.Serve0(func() recallResult {
		held, found, err := server.Recall()

		return wire.Answer[recallResult](toSurface(held, found), err)
	})
}
