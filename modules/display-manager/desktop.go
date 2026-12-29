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

type doneOutcome = cm.Result[types.Error, struct{}, types.Error]

var (
	current displaymanager.Desk
	opened  bool
)

func present(shown displaymanager.Desk) *types.Error {
	presented := display.Present(
		shown.Focused,
		types.Terminals(cm.ToList(shown.Terminals)),
		types.Windows(cm.ToList(shown.Windows)),
	)

	return presented.Err()
}

func done(failure *types.Error) doneOutcome {
	if failure != nil {
		return cm.Err[doneOutcome](*failure)
	}

	return cm.OK[doneOutcome](struct{}{})
}

func commit(next displaymanager.Desk) *types.Error {
	saved := session.Save(next.Snapshot())

	if failure := saved.Err(); failure != nil {
		return failure
	}

	next.Revision = *saved.OK()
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

	if !refusedAs(failure, types.ReasonConflict) {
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

func refusedAs(failure *types.Error, reason types.Reason) bool {
	if failure == nil {
		return false
	}

	refusal := failure.Rejected()

	return refusal != nil && refusal.Reason == reason
}

func latest() (displaymanager.Desk, bool, *types.Error) {
	found := session.Restore()

	if failure := found.Err(); failure != nil {
		return displaymanager.Desk{}, false, failure
	}

	if snapshot := found.OK().Some(); snapshot != nil {
		return displaymanager.Restored(*snapshot), true, nil
	}

	return displaymanager.Desk{}, false, nil
}

func openDesktop() doneOutcome {
	shown, kept, failure := latest()

	if failure == nil {
		failure = present(shown)
	}

	if failure == nil && !kept {
		saved := session.Save(shown.Snapshot())

		failure = saved.Err()

		if failure == nil {
			shown.Revision = *saved.OK()
		}
	}

	if failure == nil {
		current = shown
		opened = true
	}

	return done(failure)
}
