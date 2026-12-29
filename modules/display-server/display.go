//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-server/display-server"
	"topsinoty.com/os/share/contracts/call/presentation"
	"topsinoty.com/os/share/contracts/provide/display"
	"topsinoty.com/os/share/contracts/types"
)

type outcome = cm.Result[types.Error, struct{}, types.Error]

func present(focused cm.Option[types.ID], terminals types.Terminals, windows types.Windows) outcome {
	if failure := allowed("os.display#Display", "Present"); failure != nil {
		return cm.Err[outcome](*failure)
	}

	if !displayserver.Complete(windows, terminals, (*string)(focused.Some())) {
		return cm.Err[outcome](*wire.Rejected(types.ReasonInvalid))
	}

	return presentation.Show(focused, terminals, windows)
}

func init() {
	display.Exports.Present = contracts.Serve3(present)
}
