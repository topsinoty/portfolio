//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/display/build/gen/os/display/display"
	"topsinoty.com/modules/display/build/gen/os/presentation/presentation"
	"topsinoty.com/modules/display/build/gen/os/types/types"
)

type outcome = cm.Result[types.Error, struct{}, types.Error]

func present(focused cm.Option[types.ID], terminals types.Terminals, windows types.Windows) outcome {
	var keys, owners []string
	for _, window := range windows.Slice() {
		keys = append(keys, string(window.Key))
	}
	for _, terminal := range terminals.Slice() {
		owners = append(owners, string(terminal.WindowKey))
	}
	if !contracts.Complete(keys, owners, (*string)(focused.Some())) {
		return cm.Err[outcome](types.ErrorRejected(types.Rejected{Reason: types.ReasonInvalid}))
	}
	return presentation.Show(focused, terminals, windows)
}

func init() {
	display.Exports.Present = contracts.Serve3(present)
}
