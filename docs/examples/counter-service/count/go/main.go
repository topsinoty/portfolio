package main

import (
	"strconv"

	"github.com/topsinoty/topsi-lib/go/wire"
	"go.bytecodealliance.org/cm"

	"count/bindings/example/counter/counter"
	"count/bindings/os/program/program"
)

const usage = "usage: count | count add <number> | count set <number>"

type outcome = cm.Result[program.RunOutputShape, program.RunOutput, program.Error]

func init() {
	program.Exports.Run = wire.Serve1(run)
}

func run(arguments program.Arguments) outcome {
	words := arguments.Slice()

	if len(words) == 0 {
		return answer(counter.Get())
	}

	amount, err := strconv.Atoi(words[len(words)-1])

	if len(words) != 2 || err != nil {
		return said(2, usage)
	}

	switch words[0] {
	case "add":
		return answer(counter.Add(int32(amount)))
	case "set":
		return answer(counter.Set(int32(amount)))
	}

	return said(2, usage)
}

func answer(result cm.Result[int32, int32, counter.Error]) outcome {
	count, err, failed := result.Result()

	if failed {
		return cm.Err[outcome](err)
	}

	return said(0, "count: "+strconv.Itoa(int(count)))
}

func said(code int32, text string) outcome {
	return cm.OK[outcome](program.RunOutput{Code: code, Text: text})
}

func main() {}
