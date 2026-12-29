package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-manager/core"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/types"
)

type Session struct{}

func (Session) Restore() (core.Desk, error) {
	found, err := wire.Take(session.Restore())

	if err != nil {
		return core.Desk{}, err
	}

	snapshot := found.Value()

	return core.Desk{
		Revision: snapshot.Revision,
		Windows:  wire.Each(snapshot.Windows.Slice(), fromWindow),
		Focused:  string(snapshot.Focused.Value()),
	}, nil
}

func (Session) Save(desk core.Desk) (string, error) {
	return wire.ID(session.Save(session.Snapshot{
		Revision: desk.Revision,
		Windows:  types.Windows(cm.ToList(wire.Each(desk.Windows, toWindow))),
		Focused:  named(types.ID(desk.Focused)),
	}))
}

func fromWindow(window types.Window) core.Window {
	return core.Window{
		Key:         string(window.Key),
		Application: string(window.Application),
		X:           window.X,
		Y:           window.Y,
		Width:       uint64(window.Width),
		Height:      uint64(window.Height),
		Minimized:   window.Minimized,
	}
}

func toWindow(window core.Window) types.Window {
	return types.Window{
		Key:         types.ID(window.Key),
		Application: types.ID(window.Application),
		Process:     named(types.ProcessID(window.Process)),
		X:           window.X,
		Y:           window.Y,
		Width:       types.Amount(window.Width),
		Height:      types.Amount(window.Height),
		Minimized:   window.Minimized,
	}
}

func named[T ~string](id T) cm.Option[T] {
	if id == "" {
		return cm.None[T]()
	}

	return cm.Some(id)
}
