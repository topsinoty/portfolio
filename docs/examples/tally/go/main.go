package main

import (
	"strconv"

	"github.com/topsinoty/topsi-lib/go/wire"
	"go.bytecodealliance.org/cm"

	"count/bindings/demo/tally/tally"
	"count/bindings/os/program/program"
)

type outcome = cm.Result[program.RunOutputShape, program.RunOutput, program.Error]

func init() {
	program.Exports.Run = wire.Serve2(run)
}

func run(arguments program.Arguments, _ program.ID) outcome {
	total, err, failed := tally.Add(int32(arguments.Len())).Result()

	if failed {
		return cm.Err[outcome](err)
	}

	return cm.OK[outcome](program.RunOutput{Text: "total " + strconv.Itoa(int(total))})
}

func main() {}
