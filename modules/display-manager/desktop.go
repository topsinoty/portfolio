package main

import (
	"errors"
	"slices"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/types"
)

var (
	current desk
	opened  bool
)

func openDesktop() wire.Unit {
	if opened {
		return wire.Done(nil)
	}

	if err := restore(); err != nil {
		return wire.Done(err)
	}

	for at := range current.windows {
		window := &current.windows[at]

		if window.Process.Some() != nil {
			continue
		}

		if process, err := wire.Take(loader.Open(window.Application)); err == nil {
			window.Process = cm.Some(process)
		}
	}

	if err := apply(func(*desk) error { return nil }); err != nil {
		return wire.Done(err)
	}

	opened = true

	for _, window := range current.windows {
		if process := window.Process.Some(); process != nil {
			loader.Show(*process)
		}
	}

	return wire.Done(nil)
}

func find(key types.ID) (types.Window, error) {
	if !opened {
		return types.Window{}, values.Closed
	}

	at, err := current.index(key)

	if err != nil {
		return types.Window{}, err
	}

	return current.windows[at], nil
}

func change(action func(*desk) error) error {
	if !opened {
		return values.Closed
	}

	return apply(action)
}

func apply(action func(*desk) error) error {
	next := current.clone()

	if err := action(&next); err != nil {
		return err
	}

	err := commit(next)

	if !errors.Is(err, values.Conflict) {
		return err
	}

	if err := restore(); err != nil {
		return err
	}

	next = current.clone()
	refused := action(&next)

	if err := commit(next); err != nil {
		return err
	}

	return refused
}

func commit(next desk) error {
	revision, err := wire.ID(session.Save(types.Snapshot{
		Revision: next.revision,
		Windows:  types.Windows(cm.ToList(next.windows)),
		Focused:  next.focused,
	}))

	if err != nil {
		return err
	}

	next.revision = revision
	current = next

	return nil
}

func restore() error {
	found, err := wire.Take(session.Restore())

	if err != nil {
		return err
	}

	var next desk

	if snapshot := found.Some(); snapshot != nil {
		next.revision = snapshot.Revision
		next.windows = slices.Clone(cm.List[types.Window](snapshot.Windows).Slice())
		next.focused = snapshot.Focused
	}

	for _, window := range current.windows {
		at, err := next.index(window.Key)

		if err == nil {
			next.windows[at].Process = window.Process
		} else if err := stop(window); err != nil {
			return err
		}
	}

	current = next

	return nil
}
