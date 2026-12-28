//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/install/build/gen/os/files/files"
	"topsinoty.com/modules/install/build/gen/os/packages/packages"
	"topsinoty.com/modules/install/build/gen/os/program/program"
)

const (
	done    int32 = 0
	refused int32 = 1
	usage   int32 = 2
)

type outcome = cm.Result[int32, int32, program.Error]

func run(arguments program.Arguments) outcome {
	words := cm.List[string](arguments).Slice()
	if len(words) != 1 {
		return cm.OK[outcome](usage)
	}
	artifact := files.Read(files.ID(words[0]))
	if artifact.IsErr() {
		return cm.OK[outcome](refused)
	}
	installed := packages.Install(*artifact.OK())
	if installed.IsErr() {
		return cm.OK[outcome](refused)
	}
	return cm.OK[outcome](done)
}

func init() {
	program.Exports.Run = contracts.Serve1(run)
}
