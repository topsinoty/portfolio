//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/files"
	"topsinoty.com/os/share/contracts/provide/program"
)

func run(arguments program.Arguments, _ program.ID) wire.Code {
	words := arguments.Slice()

	if len(words) != 2 || words[0] != "install" {
		return cm.OK[wire.Code](wire.Misused)
	}

	artifact, err := wire.Take(files.Read(files.ID(words[1])))

	if err == nil {
		_, err = install(artifact)
	}

	if err != nil {
		return cm.OK[wire.Code](wire.Refused)
	}

	return cm.OK[wire.Code](wire.Success)
}

func init() {
	program.Exports.Run = contracts.Serve2(run)
}
