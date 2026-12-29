package main

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

func start(application types.ID, hold func(*desk, types.ProcessID) error) (types.ProcessID, error) {
	process, err := wire.Take(loader.Open(application))

	if err != nil {
		return process, err
	}

	err = change(func(next *desk) error { return hold(next, process) })

	if err != nil {
		loader.Cancel(process)

		return process, err
	}

	loader.Show(process)

	return process, nil
}

func send(window types.Window, text string, entered bool) error {
	process := window.Process.Some()

	if process == nil {
		return values.Missing
	}

	return wire.Ended(loader.Input(entered, *process, text))
}

func stop(window types.Window) error {
	process := window.Process.Some()

	if process == nil {
		return nil
	}

	err := wire.Ended(loader.Cancel(*process))

	if errors.Is(err, values.Missing) {
		return nil
	}

	return err
}
