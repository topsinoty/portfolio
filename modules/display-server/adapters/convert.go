package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/os/share/contracts/provide/session"
	"topsinoty.com/os/share/contracts/types"
)

func fromSnapshot(snapshot session.Snapshot) (core.Arrangement, core.Serving) {
	arrangement := core.Arrangement{Focused: (*string)(snapshot.Focused.Some())}
	serving := core.Serving{}

	for _, window := range snapshot.Windows.Slice() {
		arrangement.Windows = append(arrangement.Windows, core.Window{
			Key:         string(window.Key),
			Application: string(window.Application),
			X:           window.X,
			Y:           window.Y,
			Width:       uint64(window.Width),
			Height:      uint64(window.Height),
			Minimized:   window.Minimized,
		})

		if process := window.Process.Some(); process != nil {
			serving[string(*process)] = string(window.Key)
		}
	}

	return arrangement, serving
}

func toSnapshot(committed core.Session, found bool) cm.Option[session.Snapshot] {
	if !found {
		return cm.None[session.Snapshot]()
	}

	return cm.Some(session.Snapshot{
		Revision: committed.Revision,
		Windows:  types.Windows(cm.ToList(wire.Each(committed.Windows, toWindow))),
		Focused:  toFocused(committed.Focused),
	})
}

func toFocused(key *string) cm.Option[types.ID] {
	return wire.Optional((*types.ID)(key))
}

func toWindow(window core.Window) types.Window {
	return types.Window{
		Key:         types.ID(window.Key),
		Application: types.ID(window.Application),
		X:           window.X,
		Y:           window.Y,
		Width:       types.Amount(window.Width),
		Height:      types.Amount(window.Height),
		Minimized:   window.Minimized,
	}
}

func fromSurface(surface types.Surface) core.Surface {
	drawn := core.Surface{Title: surface.Title, Text: surface.Text}

	if field := surface.Field.Some(); field != nil {
		drawn.Field = &core.Field{Label: field.Label, Text: field.Text}
	}

	return drawn
}

func toSurface(surface core.Surface, found bool) cm.Option[types.Surface] {
	if !found {
		return cm.None[types.Surface]()
	}

	shown := types.Surface{Title: surface.Title, Text: surface.Text}

	if surface.Field != nil {
		shown.Field = cm.Some(types.Field{Label: surface.Field.Label, Text: surface.Field.Text})
	}

	return cm.Some(shown)
}
