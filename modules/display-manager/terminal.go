//go:build tinygo.wasm

package main

import (
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-manager/display-manager"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

var running = map[types.ID]types.ID{}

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

	name := ""
	words := strings.Fields(line)

	if len(words) > 0 {
		name = words[0]
		words = words[1:]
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

func finish(
	code cm.Option[int32],
	outcome cm.Option[types.Outcome],
	process types.ID,
	reason cm.Option[types.Reason],
) doneOutcome {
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
