package main

import (
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/types"
)

func open(role types.Contract, terminal bool) wire.Named[types.ID] {
	var key types.ID

	err := change(func(next *desk) error {
		key = next.open(role, terminal)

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
	if err := stop(key); err != nil {
		return wire.Done(err)
	}

	return wire.Done(change(func(next *desk) error {
		return next.close(key)
	}))
}
