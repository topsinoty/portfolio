package main

import (
	"fmt"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/journal"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

const restartLimit uint64 = 3

var restarted = map[types.Contract]uint64{}

func investigate() error {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return err
	}

	var failed error

	for _, expired := range takeExpired(uint64(origin.Tick)) {
		_, err := wire.Take(journal.Record("supervisor", recoverTarget(expired)))

		if failed == nil {
			failed = err
		}
	}

	return failed
}

func recoverTarget(expired observation) string {
	target := expired.target

	state, err := wire.Take(process.Inspect(types.ID(target)))

	if err != nil {
		return fmt.Sprintf(
			"%s missed its deadline and cannot be inspected: %s",
			target,
			wire.Described(err),
		)
	}

	stopped := state == types.StateTerminated || stop(target)

	waited, err := wire.Take(process.Wait(target))

	if err != nil {
		return fmt.Sprintf(
			"%s missed its deadline while %s; stop requested: %t; cleanup unconfirmed (%s), so it is not restarted",
			target,
			state,
			stopped,
			wire.Described(err),
		)
	}

	return fmt.Sprintf(
		"%s missed its deadline while %s; ended %s; %s",
		target,
		state,
		waited.End,
		restart(expired.role),
	)
}

func stop(target types.ProcessID) bool {
	if wire.Ended(process.Suspend(types.ID(target))) != nil {
		return false
	}

	return wire.Ended(process.Kill(target)) == nil
}

func restart(role cm.Option[types.Contract]) string {
	contract := role.Some()

	if contract == nil {
		return "no role to restart"
	}

	if restarted[*contract] >= restartLimit {
		return fmt.Sprintf("%s not restarted: %d restarts used", contract.Service, restartLimit)
	}

	restarted[*contract]++

	instance, err := wire.Take(loader.Require(*contract))

	if err != nil {
		return fmt.Sprintf("%s restart failed: %s", contract.Service, wire.Described(err))
	}

	return fmt.Sprintf("%s restarted as %s", contract.Service, instance)
}
