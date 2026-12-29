package main

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

func open(application types.ID) wire.Named[types.ID] {
	if !opened {
		return wire.Answer[wire.Named[types.ID]](types.ID(""), values.Closed)
	}

	var key types.ID

	_, err := start(application, func(next *desk, process types.ProcessID) error {
		key = next.open(application, process)

		return nil
	})

	return wire.Answer[wire.Named[types.ID]](key, err)
}

func place(height types.Amount, key types.ID, width types.Amount, x, y int32) wire.Unit {
	return wire.Done(change(func(next *desk) error {
		return next.place(key, x, y, width, height)
	}))
}

func minimize(key types.ID, minimized bool) wire.Unit {
	return wire.Done(change(func(next *desk) error {
		return next.minimize(key, minimized)
	}))
}

func focus(key types.ID) wire.Unit {
	return wire.Done(change(func(next *desk) error {
		return next.focus(key)
	}))
}

func shut(key types.ID) wire.Unit {
	window, err := find(key)

	if err != nil {
		return wire.Done(err)
	}

	if err := stop(window); err != nil {
		return wire.Done(err)
	}

	return wire.Done(change(func(next *desk) error {
		return next.close(key)
	}))
}

func input(entered bool, key types.ID, text string) wire.Unit {
	window, err := find(key)

	if err != nil {
		return wire.Done(err)
	}

	err = send(window, text, entered)

	if !errors.Is(err, values.Missing) {
		return wire.Done(err)
	}

	process, err := start(window.Application, func(next *desk, process types.ProcessID) error {
		return next.run(key, process)
	})

	if err != nil {
		return wire.Done(err)
	}

	return loader.Input(entered, process, text)
}
