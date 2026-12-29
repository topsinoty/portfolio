//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/provide/program"
)

func run(arguments program.Arguments, _ program.ID) wire.Code {
	if cm.List[string](arguments).Len() != 0 {
		return cm.OK[wire.Code](wire.Misused)
	}

	saved := session.Save(session.Snapshot{})

	if saved.IsErr() {
		return cm.OK[wire.Code](wire.Refused)
	}

	return cm.OK[wire.Code](wire.Success)
}

func init() {
	program.Exports.Run = contracts.Serve2(run)
}
