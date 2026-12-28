//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/programs/build/gen/os/files/files"
	"topsinoty.com/modules/programs/build/gen/os/packages/packages"
	"topsinoty.com/modules/programs/build/gen/os/program/program"
	"topsinoty.com/modules/programs/build/gen/os/session/session"
)

const (
	done    int32 = 0
	refused int32 = 1
	usage   int32 = 2
)

type outcome = cm.Result[int32, int32, program.Error]

func install(path string) int32 {
	artifact := files.Read(files.ID(path))
	if artifact.IsErr() {
		return refused
	}
	installed := packages.Install(*artifact.OK())
	if installed.IsErr() {
		return refused
	}
	return done
}

func reset() int32 {
	saved := session.Save(session.Snapshot{})
	if saved.IsErr() {
		return refused
	}
	return done
}

func run(arguments program.Arguments) outcome {
	words := cm.List[string](arguments).Slice()
	switch {
	case len(words) == 2 && words[0] == "install":
		return cm.OK[outcome](install(words[1]))
	case len(words) == 1 && words[0] == "reset":
		return cm.OK[outcome](reset())
	}
	return cm.OK[outcome](usage)
}

func init() {
	program.Exports.Run = contracts.Serve1(run)
}
