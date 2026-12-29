package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/presentation"
	"topsinoty.com/os/share/contracts/types"
)

func draw(shown types.Surface) error {
	key, err := drawnBy("Draw")

	if err != nil {
		return err
	}

	next, err := load()

	if err != nil {
		return err
	}

	next.Surfaces[key] = surface{
		Field: shown.Field.Some(),
		Text:  shown.Text,
		Title: shown.Title,
	}

	return publish(next, serving)
}

func recall() (cm.Option[types.Surface], error) {
	key, err := drawnBy("Recall")

	if err != nil {
		return cm.None[types.Surface](), err
	}

	kept, err := load()

	return kept.surface(key), err
}

func drawnBy(action string) (string, error) {
	asking, err := caller.Current()

	if err != nil {
		return "", err
	}

	if err := asking.Check(policy, "os.display#Display", action); err != nil {
		return "", err
	}

	key, found := serving[asking.Process]

	if !found {
		return "", values.Missing
	}

	return key, nil
}

func show(kept record) error {
	views := wire.Each(kept.Windows.Slice(), func(window types.Window) types.View {
		return types.View{Surface: kept.surface(string(window.Key)), Window: window}
	})

	return wire.Ended(presentation.Show(wire.Optional(kept.Focused), types.Views(cm.ToList(views))))
}
