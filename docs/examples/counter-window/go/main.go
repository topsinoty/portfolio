package main

import (
	"strconv"
	"strings"

	"github.com/topsinoty/topsi-lib/go/wire"
	"go.bytecodealliance.org/cm"

	"counter/bindings/os/display/display"
	"counter/bindings/os/program/program"
	"counter/bindings/os/types/types"
)

type (
	outcome = cm.Result[program.RunOutputShape, program.RunOutput, program.Error]
	done    = cm.Result[display.Error, struct{}, display.Error]
)

var count = 0

func init() {
	program.Exports.Run = wire.Serve1(run)
}

func run(program.Arguments) outcome {
	for {
		event, err, failed := display.Next().Result()

		if failed {
			return cm.Err[outcome](err)
		}

		if event.Closed() {
			return cm.OK[outcome](program.RunOutput{})
		}

		if _, err, failed := handle(event).Result(); failed {
			return cm.Err[outcome](err)
		}
	}
}

func handle(event display.Event) done {
	if typed := event.Input(); typed != nil {
		return input(typed.Entered, typed.Text)
	}

	last, err, failed := display.Recall().Result()

	if failed {
		return cm.Err[done](err)
	}

	if surface := last.Some(); surface != nil {
		count, _ = strconv.Atoi(strings.SplitN(surface.Text, "\n", 2)[0])
	}

	return draw("")
}

func input(entered bool, text string) done {
	if !entered {
		return cm.OK[done](struct{}{})
	}

	amount, err := strconv.Atoi(strings.TrimSpace(text))

	if err != nil {
		return draw(text + " is not a whole number")
	}

	count += amount

	return draw("")
}

func draw(note string) done {
	text := strconv.Itoa(count)

	if note != "" {
		text += "\n" + note
	}

	field := cm.Some(types.Field{Label: "Add", Text: ""})

	return display.Draw(display.Surface{Title: "Counter", Text: text, Field: field})
}

func main() {}
