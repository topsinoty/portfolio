package main

import (
	"errors"
	"strconv"
	"strings"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

var running = map[types.ProcessID]types.ID{}

func write(key types.ID, text string, submitted bool) error {
	return change(func(next *desk) error {
		found, err := next.terminal(key)

		if err != nil {
			return err
		}

		found.Transcript += text

		if submitted {
			found.Input = ""
		}

		return nil
	})
}

func stop(key types.ID) error {
	for process, owner := range running {
		if owner != key {
			continue
		}

		_, err := wire.Take(loader.Cancel(process))

		if err != nil && !errors.Is(err, values.Missing) {
			return err
		}

		delete(running, process)
	}

	return nil
}

func draft(input string, key types.ID) wire.Unit {
	return wire.Done(change(func(next *desk) error {
		found, err := next.terminal(key)

		if err == nil {
			found.Input = input
		}

		return err
	}))
}

func submit(key types.ID) wire.Unit {
	if !opened {
		return wire.Done(values.Closed)
	}

	drafted, err := current.terminal(key)

	if err != nil {
		return wire.Done(err)
	}

	for _, owner := range running {
		if owner == key {
			return wire.Done(values.Busy)
		}
	}

	line := drafted.Input

	name := ""
	words := strings.Fields(line)

	if len(words) > 0 {
		name = words[0]
		words = words[1:]
	}

	if err := write(key, "$ "+line+"\n", true); err != nil {
		return wire.Done(err)
	}

	process, err := wire.Take(loader.Launch(types.Arguments(cm.ToList(words)), types.ID(name)))

	if err != nil {
		return wire.Done(write(key, wire.Described(err)+"\n", false))
	}

	running[process] = key

	return wire.Done(nil)
}

func finish(
	code cm.Option[int32],
	outcome cm.Option[types.Outcome],
	process types.ProcessID,
	reason cm.Option[types.Reason],
) wire.Unit {
	key, known := running[process]

	if !known {
		return wire.Done(nil)
	}

	delete(running, process)

	text := wire.Described(values.Unknown)

	if exited := code.Some(); exited != nil {
		text = "exit " + strconv.Itoa(int(*exited))
	} else if refused := reason.Some(); refused != nil {
		text = wire.Described(values.Reason(*refused))
	} else if ended := outcome.Some(); ended != nil {
		text = wire.Described(values.Ending(*ended))
	}

	err := write(key, text+"\n", false)

	if errors.Is(err, values.Missing) {
		return wire.Done(nil)
	}

	return wire.Done(err)
}
