package main

import (
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

var running types.ProcessID

func input(entered bool, text string) wire.Unit {
	if !entered || running != "" {
		return wire.Done(hold(text))
	}

	return wire.Done(run(text))
}

func run(line string) error {
	next := shown
	next.Text += "$ " + line + "\n"
	next.Field = field("")

	if err := draw(next); err != nil {
		return err
	}

	name, arguments := read(line)
	process, err := wire.Take(loader.Launch(arguments, name))

	if err != nil {
		return write(wire.Described(err) + "\n")
	}

	running = process

	return nil
}

func read(line string) (types.ID, types.Arguments) {
	words := strings.Fields(line)

	if len(words) == 0 {
		return "", types.Arguments{}
	}

	return types.ID(words[0]), types.Arguments(cm.ToList(words[1:]))
}

func finish(
	code cm.Option[int32],
	outcome cm.Option[types.Outcome],
	process types.ProcessID,
	reason cm.Option[types.Reason],
) wire.Unit {
	if process != running {
		return wire.Done(nil)
	}

	running = ""

	return wire.Done(write(result(code, outcome, reason) + "\n"))
}

func result(code cm.Option[int32], outcome cm.Option[types.Outcome], reason cm.Option[types.Reason]) string {
	if exited := code.Some(); exited != nil {
		return "exit " + strconv.Itoa(int(*exited))
	}

	if refused := reason.Some(); refused != nil {
		return wire.Described(values.Reason(*refused))
	}

	if ended := outcome.Some(); ended != nil {
		return wire.Described(values.Ending(*ended))
	}

	return wire.Described(values.Unknown)
}
