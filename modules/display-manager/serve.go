//go:build tinygo.wasm

package main

import (
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-manager/display-manager"
	"topsinoty.com/os/share/contracts/call/display"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/session"
	service "topsinoty.com/os/share/contracts/provide/display-manager"
	"topsinoty.com/os/share/contracts/types"
)

type (
	doneOutcome = cm.Result[types.Error, struct{}, types.Error]
	keyOutcome  = cm.Result[string, types.ID, types.Error]
)

var (
	current displaymanager.Desk
	opened  bool
	running = map[types.ID]types.ID{}
)

func present(shown displaymanager.Desk) *types.Error {
	presented := display.Present(shown.Focused, types.Terminals(cm.ToList(shown.Terminals)), types.Windows(cm.ToList(shown.Windows)))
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
	current, opened = next, true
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
	return change(func(next *displaymanager.Desk) *types.Error {
		found, failure := next.Terminal(key)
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
		return done(wire.Rejected(types.ReasonClosed))
	}
	drafted, failure := current.Terminal(key)
	if failure != nil {
		return done(failure)
	}
	for _, owner := range running {
		if owner == key {
			return done(wire.Rejected(types.ReasonBusy))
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
	service.Exports.OpenDesktop = contracts.Serve0(openDesktop)
	service.Exports.Open = contracts.Serve2(func(role types.Contract, terminal bool) keyOutcome {
		var key types.ID
		failure := change(func(next *displaymanager.Desk) *types.Error {
			key = next.Open(role, terminal)
			return nil
		})
		if failure != nil {
			return cm.Err[keyOutcome](*failure)
		}
		return cm.OK[keyOutcome](key)
	})
	service.Exports.Place = contracts.Serve5(func(height types.Amount, key types.ID, width types.Amount, x, y int32) doneOutcome {
		return done(change(func(next *displaymanager.Desk) *types.Error { return next.Place(key, x, y, width, height) }))
	})
	service.Exports.Minimize = contracts.Serve2(func(key types.ID, minimized bool) doneOutcome {
		return done(change(func(next *displaymanager.Desk) *types.Error { return next.Minimize(key, minimized) }))
	})
	service.Exports.Focus = contracts.Serve1(func(key types.ID) doneOutcome {
		return done(change(func(next *displaymanager.Desk) *types.Error { return next.Focus(key) }))
	})
	service.Exports.Close = contracts.Serve1(func(key types.ID) doneOutcome {
		if failure := stop(key); failure != nil {
			return done(failure)
		}
		return done(change(func(next *displaymanager.Desk) *types.Error { return next.Close(key) }))
	})
	service.Exports.Draft = contracts.Serve2(func(input string, key types.ID) doneOutcome {
		return done(change(func(next *displaymanager.Desk) *types.Error {
			found, failure := next.Terminal(key)
			if failure == nil {
				found.Input = input
			}
			return failure
		}))
	})
	service.Exports.Submit = contracts.Serve1(submit)
	service.Exports.Finish = contracts.Serve4(finish)
}
