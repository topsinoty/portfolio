//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-manager/display-manager"
	"topsinoty.com/os/share/contracts/call/display"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/types"
)

var (
	current displaymanager.Desk
	opened  bool
)

func present(shown displaymanager.Desk) *types.Error {
	_, failure := wire.Take(display.Present(
		shown.Focused,
		types.Terminals(cm.ToList(shown.Terminals)),
		types.Windows(cm.ToList(shown.Windows)),
	))

	return failure
}

func commit(next displaymanager.Desk) *types.Error {
	revision, failure := wire.Take(session.Save(next.Snapshot()))

	if failure != nil {
		return failure
	}

	next.Revision = revision
	current = next
	opened = true

	return present(next)
}

func change(action func(*displaymanager.Desk) *types.Error) *types.Error {
	if !opened {
		return wire.Rejected(types.ReasonClosed)
	}

	next := current.Clone()

	if failure := action(&next); failure != nil {
		return failure
	}

	failure := commit(next)

	if !wire.RefusedAs(failure, types.ReasonConflict) {
		return failure
	}

	shown, _, failure := latest()

	if failure != nil {
		return failure
	}

	current = shown

	next = shown.Clone()

	if failure := action(&next); failure != nil {
		if unseen := present(shown); unseen != nil {
			return unseen
		}

		return failure
	}

	return commit(next)
}

func latest() (displaymanager.Desk, bool, *types.Error) {
	found, failure := wire.Take(session.Restore())

	if failure != nil {
		return displaymanager.Desk{}, false, failure
	}

	if snapshot := found.Some(); snapshot != nil {
		return displaymanager.Restored(*snapshot), true, nil
	}

	return displaymanager.Desk{}, false, nil
}

func openDesktop() wire.Unit {
	shown, kept, failure := latest()

	if failure == nil {
		failure = present(shown)
	}

	if failure == nil && !kept {
		shown.Revision, failure = wire.Take(session.Save(shown.Snapshot()))
	}

	if failure == nil {
		current = shown
		opened = true
	}

	return wire.Done(failure)
}
