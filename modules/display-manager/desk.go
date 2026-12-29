package main

import (
	"slices"
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

const home = "/home"

type desk struct {
	revision      types.ID
	filesRevision types.ID
	windows       []types.Window
	terminals     []types.Terminal
	focused       cm.Option[types.ID]
}

func restored(snapshot types.Snapshot) desk {
	return desk{
		revision:      snapshot.Revision,
		filesRevision: snapshot.FilesRevision,
		windows:       slices.Clone(cm.List[types.Window](snapshot.Windows).Slice()),
		terminals:     slices.Clone(cm.List[types.Terminal](snapshot.Terminals).Slice()),
		focused:       snapshot.Focused,
	}
}

func (desktop desk) snapshot() types.Snapshot {
	return types.Snapshot{
		Revision:      desktop.revision,
		FilesRevision: desktop.filesRevision,
		Windows:       types.Windows(cm.ToList(desktop.windows)),
		Terminals:     types.Terminals(cm.ToList(desktop.terminals)),
		Focused:       desktop.focused,
	}
}

func (desktop desk) clone() desk {
	desktop.windows = slices.Clone(desktop.windows)
	desktop.terminals = slices.Clone(desktop.terminals)

	return desktop
}

func (desktop *desk) index(key types.ID) (int, error) {
	at := slices.IndexFunc(desktop.windows, func(window types.Window) bool { return window.Key == key })

	if at < 0 {
		return at, values.Missing
	}

	return at, nil
}

func (desktop *desk) terminal(key types.ID) (*types.Terminal, error) {
	at := slices.IndexFunc(desktop.terminals, func(terminal types.Terminal) bool {
		return terminal.WindowKey == key
	})

	if at < 0 {
		return &types.Terminal{}, values.Missing
	}

	return &desktop.terminals[at], nil
}

func (desktop *desk) unfocus(key types.ID) {
	if focused := desktop.focused.Some(); focused != nil && *focused == key {
		desktop.focused = cm.None[types.ID]()
	}
}

func (desktop *desk) fresh() types.ID {
	var top uint64

	for _, window := range desktop.windows {
		digits, numbered := strings.CutPrefix(string(window.Key), "w")

		if number, err := strconv.ParseUint(digits, 10, 64); numbered && err == nil && number > top {
			top = number
		}
	}

	return types.ID("w" + strconv.FormatUint(top+1, 10))
}

func (desktop *desk) open(role types.Contract, terminal bool) types.ID {
	key := desktop.fresh()

	desktop.windows = append(desktop.windows, types.Window{
		Key:    key,
		Role:   role,
		X:      32,
		Y:      32,
		Width:  640,
		Height: 400,
	})

	if terminal {
		desktop.terminals = append(desktop.terminals, types.Terminal{WindowKey: key, CWD: home})
	}

	desktop.focused = cm.Some(key)

	return key
}

func (desktop *desk) place(key types.ID, x, y int32, width, height types.Amount) error {
	if width == 0 || height == 0 {
		return values.Invalid
	}

	at, err := desktop.index(key)

	if err == nil {
		window := &desktop.windows[at]
		window.X, window.Y, window.Width, window.Height = x, y, width, height
	}

	return err
}

func (desktop *desk) minimize(key types.ID, minimized bool) error {
	at, err := desktop.index(key)

	if err != nil {
		return err
	}

	desktop.windows[at].Minimized = minimized

	if minimized {
		desktop.unfocus(key)
	}

	return nil
}

func (desktop *desk) focus(key types.ID) error {
	at, err := desktop.index(key)

	if err != nil {
		return err
	}

	window := desktop.windows[at]
	window.Minimized = false
	desktop.windows = append(slices.Delete(desktop.windows, at, at+1), window)
	desktop.focused = cm.Some(key)

	return nil
}

func (desktop *desk) close(key types.ID) error {
	at, err := desktop.index(key)

	if err != nil {
		return err
	}

	desktop.windows = slices.Delete(desktop.windows, at, at+1)
	desktop.terminals = slices.DeleteFunc(desktop.terminals, func(terminal types.Terminal) bool {
		return terminal.WindowKey == key
	})

	desktop.unfocus(key)

	return nil
}
