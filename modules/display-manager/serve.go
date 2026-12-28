//go:build tinygo.wasm

package main

import (
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/display-manager/build/gen/os/display-manager/display-manager"
	"topsinoty.com/modules/display-manager/build/gen/os/display/display"
	"topsinoty.com/modules/display-manager/build/gen/os/program/program"
	"topsinoty.com/modules/display-manager/build/gen/os/session/session"
	"topsinoty.com/modules/display-manager/build/gen/os/types/types"
)

type (
	doneOutcome = cm.Result[types.Error, struct{}, types.Error]
	keyOutcome  = cm.Result[string, types.ID, types.Error]
	runOutcome  = cm.Result[int32, int32, types.Error]
)

var (
	current desk
	opened  bool
)

func present(shown desk) *types.Error {
	presented := display.Present(shown.focused, types.Terminals(cm.ToList(shown.terminals)), types.Windows(cm.ToList(shown.windows)))
	return presented.Err()
}

func done(failure *types.Error) doneOutcome {
	if failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	return cm.OK[doneOutcome](struct{}{})
}

func commit(next desk) *types.Error {
	saved := session.Save(next.snapshot())
	if failure := saved.Err(); failure != nil {
		return failure
	}
	current, opened = next, true
	return present(next)
}

func change(action func(*desk) *types.Error) *types.Error {
	if !opened {
		return rejected(types.ReasonClosed)
	}
	next := current.clone()
	if failure := action(&next); failure != nil {
		return failure
	}
	return commit(next)
}

func latest() (desk, bool, *types.Error) {
	found := session.Restore()
	if failure := found.Err(); failure != nil {
		return desk{}, false, failure
	}
	if snapshot := found.OK().Some(); snapshot != nil {
		return restored(*snapshot), true, nil
	}
	return desk{}, false, nil
}

func openDesktop() doneOutcome {
	shown, kept, failure := latest()
	if failure == nil {
		failure = present(shown)
	}
	if failure == nil && !kept {
		saved := session.Save(shown.snapshot())
		failure = saved.Err()
	}
	if failure == nil {
		current, opened = shown, true
	}
	return done(failure)
}

func status(outcome runOutcome) string {
	if failure := outcome.Err(); failure != nil {
		if refusal := failure.Rejected(); refusal != nil {
			return "refused " + strings.ToUpper(refusal.Reason.String())
		}
		return "interrupted " + strings.ToUpper(failure.Interrupted().Outcome.String())
	}
	return "exit " + strconv.Itoa(int(*outcome.OK()))
}

func submit(key types.ID) doneOutcome {
	if !opened {
		return done(rejected(types.ReasonClosed))
	}
	drafted, failure := current.terminal(key)
	if failure != nil {
		return done(failure)
	}
	line := drafted.Input
	outcome := program.Run(types.Arguments(cm.ToList(strings.Fields(line))))
	next, _, failure := latest()
	if failure != nil {
		return done(failure)
	}
	if found, failure := next.terminal(key); failure == nil {
		found.Transcript += "$ " + line + "\n" + status(outcome) + "\n"
		found.Input = ""
	}
	return done(commit(next))
}

func init() {
	displaymanager.Exports.OpenDesktop = contracts.Serve0(openDesktop)
	displaymanager.Exports.Open = contracts.Serve2(func(role types.Contract, terminal bool) keyOutcome {
		var key types.ID
		failure := change(func(next *desk) *types.Error {
			key = next.open(role, terminal)
			return nil
		})
		if failure != nil {
			return cm.Err[keyOutcome](*failure)
		}
		return cm.OK[keyOutcome](key)
	})
	displaymanager.Exports.Place = contracts.Serve5(func(height types.Amount, key types.ID, width types.Amount, x, y int32) doneOutcome {
		return done(change(func(next *desk) *types.Error { return next.place(key, x, y, width, height) }))
	})
	displaymanager.Exports.Minimize = contracts.Serve2(func(key types.ID, minimized bool) doneOutcome {
		return done(change(func(next *desk) *types.Error { return next.minimize(key, minimized) }))
	})
	displaymanager.Exports.Focus = contracts.Serve1(func(key types.ID) doneOutcome {
		return done(change(func(next *desk) *types.Error { return next.focus(key) }))
	})
	displaymanager.Exports.Close = contracts.Serve1(func(key types.ID) doneOutcome {
		return done(change(func(next *desk) *types.Error { return next.close(key) }))
	})
	displaymanager.Exports.Draft = contracts.Serve2(func(input string, key types.ID) doneOutcome {
		return done(change(func(next *desk) *types.Error {
			found, failure := next.terminal(key)
			if failure == nil {
				found.Input = input
			}
			return failure
		}))
	})
	displaymanager.Exports.Submit = contracts.Serve1(submit)
}
