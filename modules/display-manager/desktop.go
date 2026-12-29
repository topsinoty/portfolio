package main

import (
	"errors"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/display"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/types"
)

var (
	current desk
	opened  bool
)

func present(shown desk) error {
	_, err := wire.Take(display.Present(
		shown.focused,
		types.Terminals(cm.ToList(shown.terminals)),
		types.Windows(cm.ToList(shown.windows)),
	))

	return err
}

func commit(next desk) error {
	revision, err := wire.Take(session.Save(next.snapshot()))

	if err != nil {
		return err
	}

	next.revision = revision
	current = next
	opened = true

	return present(next)
}

func change(action func(*desk) error) error {
	if !opened {
		return values.Closed
	}

	next := current.clone()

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

	next = shown.clone()

	if err := action(&next); err != nil {
		if unseen := present(shown); unseen != nil {
			return unseen
		}

		return err
	}

	return commit(next)
}

func latest() (desk, bool, error) {
	found, err := wire.Take(session.Restore())

	if err != nil {
		return desk{}, false, err
	}

	if snapshot := found.Some(); snapshot != nil {
		return restored(*snapshot), true, nil
	}

	return desk{}, false, nil
}

func openDesktop() wire.Unit {
	shown, kept, err := latest()

	if err == nil {
		err = present(shown)
	}

	if err == nil && !kept {
		shown.revision, err = wire.Take(session.Save(shown.snapshot()))
	}

	if err == nil {
		current = shown
		opened = true
	}

	return wire.Done(err)
}
