//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-server/display-server"
	"topsinoty.com/os/share/contracts/call/presentation"
	"topsinoty.com/os/share/contracts/provide/display"
	"topsinoty.com/os/share/contracts/types"
)

func present(focused cm.Option[types.ID], terminals types.Terminals, windows types.Windows) wire.Unit {
	if err := allowed("os.display#Display", "Present"); err != nil {
		return wire.Done(err)
	}

	if !displayserver.Complete(windows, terminals, (*string)(focused.Some())) {
		return wire.Done(values.Invalid)
	}

	return presentation.Show(focused, terminals, windows)
}

func init() {
	display.Exports.Present = contracts.Serve3(present)
}
