package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/presentation"
	"topsinoty.com/os/share/contracts/types"
)

func present(focused cm.Option[types.ID], terminals types.Terminals, windows types.Windows) wire.Unit {
	if err := allowed("os.display#Display", "Present"); err != nil {
		return wire.Done(err)
	}

	if !complete(windows, terminals, (*string)(focused.Some())) {
		return wire.Done(values.Invalid)
	}

	return presentation.Show(focused, terminals, windows)
}

func complete(windows types.Windows, terminals types.Terminals, focused *string) bool {
	keys := map[types.ID]bool{}

	for _, window := range windows.Slice() {
		keys[window.Key] = true
	}

	claimed := map[types.ID]bool{}

	for _, terminal := range terminals.Slice() {
		if !keys[terminal.WindowKey] || claimed[terminal.WindowKey] {
			return false
		}

		claimed[terminal.WindowKey] = true
	}

	return len(keys) == len(windows.Slice()) && (focused == nil || keys[types.ID(*focused)])
}
