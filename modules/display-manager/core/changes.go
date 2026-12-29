package core

import "topsinoty.com/modules/contracts/values"

type Change interface {
	edit(desk *Desk) error
}

type Place struct {
	Key    string
	X      int32
	Y      int32
	Width  uint64
	Height uint64
}

func (change Place) edit(desk *Desk) error {
	if change.Width == 0 || change.Height == 0 {
		return values.Invalid
	}

	window, err := desk.window(change.Key)

	if err != nil {
		return err
	}

	window.X = change.X
	window.Y = change.Y
	window.Width = change.Width
	window.Height = change.Height

	return nil
}

type Minimize struct {
	Key       string
	Minimized bool
}

func (change Minimize) edit(desk *Desk) error {
	window, err := desk.window(change.Key)

	if err != nil {
		return err
	}

	window.Minimized = change.Minimized

	if change.Minimized {
		desk.unfocus(change.Key)
	}

	return nil
}

type Focus struct {
	Key string
}

func (change Focus) edit(desk *Desk) error {
	window, err := desk.window(change.Key)

	if err != nil {
		return err
	}

	raised := *window
	raised.Minimized = false
	desk.remove(change.Key)
	desk.Windows = append(desk.Windows, raised)
	desk.Focused = change.Key

	return nil
}

type addWindow struct {
	application string
	process     string
}

func (change addWindow) edit(desk *Desk) error {
	key := desk.freshKey()

	desk.Windows = append(desk.Windows, Window{
		Key:         key,
		Application: change.application,
		Process:     change.process,
		X:           32,
		Y:           32,
		Width:       640,
		Height:      400,
	})

	desk.Focused = key

	return nil
}

type serveWindow struct {
	key     string
	process string
}

func (change serveWindow) edit(desk *Desk) error {
	window, err := desk.window(change.key)

	if err != nil {
		return err
	}

	window.Process = change.process

	return nil
}

type removeWindow struct {
	key string
}

func (change removeWindow) edit(desk *Desk) error {
	if _, err := desk.window(change.key); err != nil {
		return err
	}

	desk.remove(change.key)
	desk.unfocus(change.key)

	return nil
}
