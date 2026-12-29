package main

import (
	"github.com/topsinoty/topsi-lib/go/wire"
	"go.bytecodealliance.org/cm"

	"notes/bindings/os/application/application"
	"notes/bindings/os/display/display"
	"notes/bindings/os/types/types"
)

type result = cm.Result[application.Error, struct{}, application.Error]

var shown = display.Surface{Title: "Notes", Field: field("")}

func init() {
	application.Exports.Show = wire.Serve0(show)
	application.Exports.Input = wire.Serve2(input)
	application.Exports.Finish = wire.Serve5(finish)
}

func field(text string) cm.Option[types.Field] {
	return cm.Some(types.Field{Label: "New note", Text: text})
}

func show() result {
	held, err, failed := display.Recall().Result()

	if failed {
		return cm.Err[result](err)
	}

	if surface := held.Some(); surface != nil {
		shown = *surface
	}

	return draw()
}

func input(entered bool, text string) result {
	if entered {
		shown.Text += text + "\n"
		text = ""
	}

	shown.Field = field(text)

	return draw()
}

func finish(
	cm.Option[int32],
	cm.Option[application.Outcome],
	application.ProcessID,
	cm.Option[application.Reason],
	cm.Option[string],
) result {
	return cm.OK[result](struct{}{})
}

func draw() result {
	return display.Draw(shown)
}

func main() {}
