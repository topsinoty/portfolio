//go:build tinygo.wasm

package main

import (
	"errors"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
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

func present(shown displaymanager.Desk) error {
	_, err := wire.Take(display.Present(
		shown.Focused,
		types.Terminals(cm.ToList(shown.Terminals)),
		types.Windows(cm.ToList(shown.Windows)),
	))

	return err
}

func commit(next displaymanager.Desk) error {
	revision, err := wire.Take(session.Save(next.Snapshot()))

	if err != nil {
		return err
	}

	next.Revision = revision
	current = next
	opened = true

	return present(next)
}

func change(action func(*displaymanager.Desk) error) error {
	if !opened {
		return values.Closed
	}

	next := current.Clone()

	if err := action(&next); err != nil {
		return err
	}

	err := commit(next)

	if !errors.Is(err, values.Conflict) {
		return err
	}

	shown, _, err := latest()

	if err != nil {
		return err
	}

	current = shown

	next = shown.Clone()

	if err := action(&next); err != nil {
		if unseen := present(shown); unseen != nil {
			return unseen
		}

		return err
	}

	return commit(next)
}

func latest() (displaymanager.Desk, bool, error) {
	found, err := wire.Take(session.Restore())

	if err != nil {
		return displaymanager.Desk{}, false, err
	}

	if snapshot := found.Some(); snapshot != nil {
		return displaymanager.Restored(*snapshot), true, nil
	}

	return displaymanager.Desk{}, false, nil
}

func openDesktop() wire.Unit {
	shown, kept, err := latest()

	if err == nil {
		err = present(shown)
	}

	if err == nil && !kept {
		shown.Revision, err = wire.Take(session.Save(shown.Snapshot()))
	}

	if err == nil {
		current = shown
		opened = true
	}

	return wire.Done(err)
}
