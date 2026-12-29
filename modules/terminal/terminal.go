package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/display"
	"topsinoty.com/os/share/contracts/types"
)

var (
	shown = types.Surface{
		Field: field(""),
		Title: "Terminal",
	}
	recalled bool
)

func field(line string) cm.Option[types.Field] {
	return cm.Some(types.Field{Label: "Command line in /home", Text: line})
}

func show() wire.Unit {
	if err := recall(); err != nil {
		return wire.Done(err)
	}

	return wire.Done(draw(shown))
}

func recall() error {
	if recalled {
		return nil
	}

	held, err := wire.Take(display.Recall())

	if err != nil {
		return err
	}

	if surface := held.Some(); surface != nil {
		shown = *surface
	}

	recalled = true

	return nil
}

func draw(next types.Surface) error {
	err := wire.Ended(display.Draw(next))

	if err == nil {
		shown = next
	}

	return err
}

func hold(line string) error {
	next := shown
	next.Field = field(line)

	return draw(next)
}

func write(text string) error {
	next := shown
	next.Text += text

	return draw(next)
}
