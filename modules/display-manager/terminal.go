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

		_, failure := wire.Take(loader.Cancel(process))

		if failure != nil && !wire.RefusedAs(failure, types.ReasonMissing) {
			return failure
		}

		delete(running, process)
	}

	return nil
}

func submit(key types.ID) wire.Unit {
	if !opened {
		return wire.Done(wire.Rejected(types.ReasonClosed))
	}

	drafted, failure := current.Terminal(key)

	if failure != nil {
		return wire.Done(failure)
	}

	for _, owner := range running {
		if owner == key {
			return wire.Done(wire.Rejected(types.ReasonBusy))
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
		return wire.Done(failure)
	}

	process, failure := wire.Take(loader.Launch(types.Arguments(cm.ToList(words)), types.ID(name)))

	if failure != nil {
		return wire.Done(write(key, wire.Described(failure)+"\n", false))
	}

	running[process] = key

	return wire.Done(nil)
}

func finish(
	code cm.Option[int32],
	outcome cm.Option[types.Outcome],
	process types.ID,
	reason cm.Option[types.Reason],
) wire.Unit {
	key, known := running[process]

	if !known {
		return wire.Done(nil)
	}

	delete(running, process)

	text := wire.Described(wire.Interrupted(types.OutcomeUnknown))

	if exited := code.Some(); exited != nil {
		text = "exit " + strconv.Itoa(int(*exited))
	} else if refused := reason.Some(); refused != nil {
		text = wire.Described(wire.Rejected(*refused))
	} else if ended := outcome.Some(); ended != nil {
		text = wire.Described(wire.Interrupted(*ended))
	}

	failure := write(key, text+"\n", false)

	if wire.RefusedAs(failure, types.ReasonMissing) {
		return wire.Done(nil)
	}

	return wire.Done(failure)
}
