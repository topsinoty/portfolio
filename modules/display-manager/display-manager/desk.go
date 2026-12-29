package displaymanager

import (
	"slices"
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

const home = "/home"

type Desk struct {
	Revision      types.ID
	filesRevision types.ID
	Windows       []types.Window
	Terminals     []types.Terminal
	Focused       cm.Option[types.ID]
}

func Restored(snapshot types.Snapshot) Desk {
	return Desk{
		Revision:      snapshot.Revision,
		filesRevision: snapshot.FilesRevision,
		Windows:       slices.Clone(cm.List[types.Window](snapshot.Windows).Slice()),
		Terminals:     slices.Clone(cm.List[types.Terminal](snapshot.Terminals).Slice()),
		Focused:       snapshot.Focused,
	}
}

func (desktop Desk) Snapshot() types.Snapshot {
	return types.Snapshot{
		Revision:      desktop.Revision,
		FilesRevision: desktop.filesRevision,
		Windows:       types.Windows(cm.ToList(desktop.Windows)),
		Terminals:     types.Terminals(cm.ToList(desktop.Terminals)),
		Focused:       desktop.Focused,
	}
}

func (desktop Desk) Clone() Desk {
	desktop.Windows = slices.Clone(desktop.Windows)
	desktop.Terminals = slices.Clone(desktop.Terminals)

	return desktop
}

func (desktop *Desk) index(key types.ID) (int, error) {
	at := slices.IndexFunc(desktop.Windows, func(window types.Window) bool { return window.Key == key })

	if at < 0 {
		return at, values.Missing
	}

	return at, nil
}

func (desktop *Desk) Terminal(key types.ID) (*types.Terminal, error) {
	at := slices.IndexFunc(desktop.Terminals, func(terminal types.Terminal) bool {
		return terminal.WindowKey == key
	})

	if at < 0 {
		return &types.Terminal{}, values.Missing
	}

	return &desktop.Terminals[at], nil
}

func (desktop *Desk) unfocus(key types.ID) {
	if focused := desktop.Focused.Some(); focused != nil && *focused == key {
		desktop.Focused = cm.None[types.ID]()
	}
}

func (desktop *Desk) fresh() types.ID {
	var top uint64

	for _, window := range desktop.Windows {
		digits, numbered := strings.CutPrefix(string(window.Key), "w")

		if number, err := strconv.ParseUint(digits, 10, 64); numbered && err == nil && number > top {
			top = number
		}
	}

	return types.ID("w" + strconv.FormatUint(top+1, 10))
}

func (desktop *Desk) Open(role types.Contract, terminal bool) types.ID {
	key := desktop.fresh()

	desktop.Windows = append(desktop.Windows, types.Window{
		Key:    key,
		Role:   role,
		X:      32,
		Y:      32,
		Width:  640,
		Height: 400,
	})

	if terminal {
		desktop.Terminals = append(desktop.Terminals, types.Terminal{WindowKey: key, CWD: home})
	}

	desktop.Focused = cm.Some(key)

	return key
}

func (desktop *Desk) Place(key types.ID, x, y int32, width, height types.Amount) error {
	if width == 0 || height == 0 {
		return values.Invalid
	}

	at, err := desktop.index(key)

	if err == nil {
		window := &desktop.Windows[at]
		window.X, window.Y, window.Width, window.Height = x, y, width, height
	}

	return err
}

func (desktop *Desk) Minimize(key types.ID, minimized bool) error {
	at, err := desktop.index(key)

	if err != nil {
		return err
	}

	desktop.Windows[at].Minimized = minimized

	if minimized {
		desktop.unfocus(key)
	}

	return nil
}

func (desktop *Desk) Focus(key types.ID) error {
	at, err := desktop.index(key)

	if err != nil {
		return err
	}

	window := desktop.Windows[at]
	window.Minimized = false
	desktop.Windows = append(slices.Delete(desktop.Windows, at, at+1), window)
	desktop.Focused = cm.Some(key)

	return nil
}

func (desktop *Desk) Close(key types.ID) error {
	at, err := desktop.index(key)

	if err != nil {
		return err
	}

	desktop.Windows = slices.Delete(desktop.Windows, at, at+1)
	desktop.Terminals = slices.DeleteFunc(desktop.Terminals, func(terminal types.Terminal) bool {
		return terminal.WindowKey == key
	})

	desktop.unfocus(key)

	return nil
}
