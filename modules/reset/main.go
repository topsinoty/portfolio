package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/wire"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/provide/program"
)

func init() {
	program.Exports.Run = wire.Serve2(run)
}

func run(arguments program.Arguments, _ program.ID) wire.Code {
	if arguments.Len() != 0 {
		return cm.OK[wire.Code](wire.Misused)
	}

	if _, err := wire.Take(session.Save(session.Snapshot{})); err != nil {
		return cm.OK[wire.Code](wire.Refused)
	}

	return cm.OK[wire.Code](wire.Success)
}

func main() {}
