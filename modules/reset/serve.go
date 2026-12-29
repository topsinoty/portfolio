//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/provide/program"
)

const (
	done    int32 = 0
	refused int32 = 1
	usage   int32 = 2
)

type outcome = cm.Result[int32, int32, program.Error]

func run(arguments program.Arguments, _ program.ID) outcome {
	if cm.List[string](arguments).Len() != 0 {
		return cm.OK[outcome](usage)
	}

	saved := session.Save(session.Snapshot{})

	if saved.IsErr() {
		return cm.OK[outcome](refused)
	}

	return cm.OK[outcome](done)
}

func init() {
	program.Exports.Run = contracts.Serve2(run)
}
