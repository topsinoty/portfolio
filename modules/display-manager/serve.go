//go:build tinygo.wasm

package main

import (
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/call/display"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/session"
	"topsinoty.com/os/share/contracts/provide/display-manager"
	"topsinoty.com/os/share/contracts/types"
)

type (
	doneOutcome = cm.Result[types.Error, struct{}, types.Error]
	keyOutcome  = cm.Result[string, types.ID, types.Error]
)

var (
	current desk
	opened  bool
	running = map[types.ID]types.ID{}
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
	next.revision = *saved.OK()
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
	failure := commit(next)
	if !refusedAs(failure, types.ReasonConflict) {
		return failure
	}
	shown, _, failure := latest()
	if failure != nil {
		return failure
	}
	current = shown
	next = shown.clone()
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
		if failure == nil {
			shown.revision = *saved.OK()
		}
	}
	if failure == nil {
		current, opened = shown, true
	}
	return done(failure)
}

func refusal(reason types.Reason) string {
	return "refused " + strings.ToUpper(reason.String()) + "\n"
}

func interruption(outcome types.Outcome) string {
	return "interrupted " + strings.ToUpper(outcome.String()) + "\n"
}

func described(failure *types.Error) string {
	if found := failure.Rejected(); found != nil {
		return refusal(found.Reason)
	}
	return interruption(failure.Interrupted().Outcome)
}

func write(key types.ID, text string, submitted bool) *types.Error {
	return change(func(next *desk) *types.Error {
		found, failure := next.terminal(key)
		if failure != nil {
			return failure
		}
		found.Transcript += text
		if submitted {
			found.Input = ""
		}
		return nil
	})
}

func stop(key types.ID) *types.Error {
	for process, owner := range running {
		if owner != key {
			continue
		}
		cancelled := loader.Cancel(process)
		if failure := cancelled.Err(); failure != nil && !refusedAs(failure, types.ReasonMissing) {
			return failure
		}
		delete(running, process)
	}
	return nil
}

func submit(key types.ID) doneOutcome {
	if !opened {
		return done(rejected(types.ReasonClosed))
	}
	drafted, failure := current.terminal(key)
	if failure != nil {
		return done(failure)
	}
	for _, owner := range running {
		if owner == key {
			return done(rejected(types.ReasonBusy))
		}
	}
	line := drafted.Input
	name, words := "", strings.Fields(line)
	if len(words) > 0 {
		name, words = words[0], words[1:]
	}
	if failure := write(key, "$ "+line+"\n", true); failure != nil {
		return done(failure)
	}
	launched := loader.Launch(types.Arguments(cm.ToList(words)), types.ID(name))
	if failure := launched.Err(); failure != nil {
		return done(write(key, described(failure), false))
	}
	running[*launched.OK()] = key
	return done(nil)
}

func finish(code cm.Option[int32], outcome cm.Option[types.Outcome], process types.ID, reason cm.Option[types.Reason]) doneOutcome {
	key, known := running[process]
	if !known {
		return done(nil)
	}
	delete(running, process)
	text := interruption(types.OutcomeUnknown)
	if exited := code.Some(); exited != nil {
		text = "exit " + strconv.Itoa(int(*exited)) + "\n"
	} else if refused := reason.Some(); refused != nil {
		text = refusal(*refused)
	} else if ended := outcome.Some(); ended != nil {
		text = interruption(*ended)
	}
	failure := write(key, text, false)
	if refusedAs(failure, types.ReasonMissing) {
		return done(nil)
	}
	return done(failure)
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
		if failure := stop(key); failure != nil {
			return done(failure)
		}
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
	displaymanager.Exports.Finish = contracts.Serve4(finish)
}
