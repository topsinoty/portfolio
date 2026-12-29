//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/display-manager/display-manager"
	service "topsinoty.com/os/share/contracts/provide/display-manager"
	"topsinoty.com/os/share/contracts/types"
)

type keyOutcome = cm.Result[string, types.ID, types.Error]

func open(role types.Contract, terminal bool) keyOutcome {
	var key types.ID

	failure := change(func(next *displaymanager.Desk) *types.Error {
		key = next.Open(role, terminal)

		return nil
	})

	if failure != nil {
		return cm.Err[keyOutcome](*failure)
	}

	return cm.OK[keyOutcome](key)
}

func place(height types.Amount, key types.ID, width types.Amount, x, y int32) doneOutcome {
	return done(change(func(next *displaymanager.Desk) *types.Error {
		return next.Place(key, x, y, width, height)
	}))
}

func minimize(key types.ID, minimized bool) doneOutcome {
	return done(change(func(next *displaymanager.Desk) *types.Error {
		return next.Minimize(key, minimized)
	}))
}

func focus(key types.ID) doneOutcome {
	return done(change(func(next *displaymanager.Desk) *types.Error {
		return next.Focus(key)
	}))
}

func shut(key types.ID) doneOutcome {
	if failure := stop(key); failure != nil {
		return done(failure)
	}

	return done(change(func(next *displaymanager.Desk) *types.Error {
		return next.Close(key)
	}))
}

func draft(input string, key types.ID) doneOutcome {
	return done(change(func(next *displaymanager.Desk) *types.Error {
		found, failure := next.Terminal(key)

		if failure == nil {
			found.Input = input
		}

		return failure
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
