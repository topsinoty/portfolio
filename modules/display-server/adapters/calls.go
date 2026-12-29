package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/os/share/contracts/call/files"
	"topsinoty.com/os/share/contracts/call/presentation"
	"topsinoty.com/os/share/contracts/call/storage"
	"topsinoty.com/os/share/contracts/types"
)

const sessionKey types.ID = "session/committed"

type (
	Files        struct{}
	Storage      struct{}
	Presentation struct{}
)

func (Files) Checkpoint() (string, error) {
	return wire.ID(files.Checkpoint())
}

func (Files) Restore(revision string) error {
	return wire.Ended(files.Restore(files.Revision(revision)))
}

func (Storage) Load() (core.Session, error) {
	stored, err := wire.Take(storage.Get(sessionKey))

	if err != nil {
		return core.Session{}, err
	}

	encoded := stored.Some()

	if encoded == nil {
		return core.Session{}, nil
	}

	return decode(encoded.Slice())
}

func (Storage) Save(session core.Session) error {
	return wire.Ended(storage.Put(cm.ToList(encode(session)), sessionKey))
}

func (Presentation) Show(session core.Session) {
	views := wire.Each(session.Windows, func(window core.Window) presentation.View {
		surface, held := session.Held[window.Key]

		return presentation.View{Window: toWindow(window), Surface: toSurface(surface, held)}
	})

	presentation.Show(toFocused(session.Focused), presentation.Views(cm.ToList(views)))
}
