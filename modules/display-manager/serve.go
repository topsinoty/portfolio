//go:build tinygo.wasm

package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-manager/display-manager"
	service "topsinoty.com/os/share/contracts/provide/display-manager"
	"topsinoty.com/os/share/contracts/types"
)

func open(role types.Contract, terminal bool) wire.Named[types.ID] {
	var key types.ID

	err := change(func(next *displaymanager.Desk) error {
		key = next.Open(role, terminal)

		return nil
	})

	return wire.Answer[wire.Named[types.ID]](key, err)
}

func place(height types.Amount, key types.ID, width types.Amount, x, y int32) wire.Unit {
	return wire.Done(change(func(next *displaymanager.Desk) error {
		return next.Place(key, x, y, width, height)
	}))
}

func minimize(key types.ID, minimized bool) wire.Unit {
	return wire.Done(change(func(next *displaymanager.Desk) error {
		return next.Minimize(key, minimized)
	}))
}

func focus(key types.ID) wire.Unit {
	return wire.Done(change(func(next *displaymanager.Desk) error {
		return next.Focus(key)
	}))
}

func shut(key types.ID) wire.Unit {
	if err := stop(key); err != nil {
		return wire.Done(err)
	}

	return wire.Done(change(func(next *displaymanager.Desk) error {
		return next.Close(key)
	}))
}

func draft(input string, key types.ID) wire.Unit {
	return wire.Done(change(func(next *displaymanager.Desk) error {
		found, err := next.Terminal(key)

		if err == nil {
			found.Input = input
		}

		return err
	}))
}

func init() {
	service.Exports.OpenDesktop = contracts.Serve0(openDesktop)
	service.Exports.Open = contracts.Serve2(open)
	service.Exports.Place = contracts.Serve5(place)
	service.Exports.Minimize = contracts.Serve2(minimize)
	service.Exports.Focus = contracts.Serve1(focus)
	service.Exports.Close = contracts.Serve1(shut)
	service.Exports.Draft = contracts.Serve2(draft)
	service.Exports.Submit = contracts.Serve1(submit)
	service.Exports.Finish = contracts.Serve4(finish)
}
