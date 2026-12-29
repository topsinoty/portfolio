//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/call/files"
	"topsinoty.com/os/share/contracts/provide/program"
)

const (
	done    int32 = 0
	refused int32 = 1
	usage   int32 = 2
)

type ran = cm.Result[int32, int32, program.Error]

func run(arguments program.Arguments, _ program.ID) ran {
	words := cm.List[string](arguments).Slice()

	if len(words) != 2 || words[0] != "install" {
		return cm.OK[ran](usage)
	}

	artifact := files.Read(files.ID(words[1]))

	if artifact.IsErr() {
		return cm.OK[ran](refused)
	}

	kept := install(*artifact.OK())

	if kept.IsErr() {
		return cm.OK[ran](refused)
	}

	return cm.OK[ran](done)
}

func init() {
	program.Exports.Run = contracts.Serve2(run)
}
