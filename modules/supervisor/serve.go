//go:build tinygo.wasm

package main

import (
	"fmt"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/supervisor/supervisor"
	"topsinoty.com/os/share/contracts/call/journal"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/process"
	service "topsinoty.com/os/share/contracts/provide/supervisor"
	"topsinoty.com/os/share/contracts/types"
)

const restarts uint64 = 3

var (
	watches   supervisor.Watches
	restarted = map[types.Contract]uint64{}
)

func restart(role cm.Option[types.Contract]) string {
	contract := role.Some()

	if contract == nil {
		return "no role to restart"
	}

	if restarted[*contract] >= restarts {
		return fmt.Sprintf("%s not restarted: %d restarts used", contract.Service, restarts)
	}

	restarted[*contract]++

	instance, failure := wire.Take(loader.Require(*contract))

	if failure != nil {
		return fmt.Sprintf("%s restart failed: %s", contract.Service, wire.Described(failure))
	}

	return fmt.Sprintf("%s restarted as %s", contract.Service, instance)
}

func examine(found supervisor.Watch) string {
	target := types.ID(found.Target)

	state, failure := wire.Take(process.Inspect(target))

	if failure != nil {
		return fmt.Sprintf(
			"%s missed its deadline and cannot be inspected: %s",
			target,
			wire.Described(failure),
		)
	}

	stopped := state == types.StateTerminated

	if !stopped {
		stopped = halted(target)
	}

	waited, failure := wire.Take(process.Wait(target))

	if failure != nil {
		return fmt.Sprintf(
			"%s missed its deadline while %s; stop requested: %t; cleanup unconfirmed (%s), so it is not restarted",
			target,
			state,
			stopped,
			wire.Described(failure),
		)
	}

	return fmt.Sprintf(
		"%s missed its deadline while %s; ended %s; %s",
		target,
		state,
		waited.End,
		restart(found.Role),
	)
}

func halted(target types.ID) bool {
	if wire.Ended(process.Suspend(target)).Failed {
		return false
	}

	return !wire.Ended(process.Kill(target)).Failed
}

func fills(caller types.ID, role types.Contract) *types.Error {
	instance, failure := wire.Take(loader.Require(role))

	if failure != nil {
		return failure
	}

	filling, failure := wire.Take(loader.Locate(instance))

	if failure != nil {
		return failure
	}

	if filling != caller {
		return wire.Rejected(types.ReasonDenied)
	}

	return nil
}

func watch(interval types.Amount, target types.ID, role cm.Option[types.Contract]) (types.ID, *types.Error) {
	origin, failure := wire.Take(process.Origin())

	if failure != nil {
		return "", failure
	}

	if origin.Process != target {
		return "", wire.Rejected(types.ReasonDenied)
	}

	deadline, late := values.Deadline(uint64(origin.Tick), uint64(interval))

	if late.Failed {
		return "", wire.Refusal(late)
	}

	if contract := role.Some(); contract != nil {
		if failure := fills(target, *contract); failure != nil {
			return "", failure
		}
	}

	return types.ID(watches.Add(supervisor.Watch{
		Target:   string(target),
		Interval: uint64(interval),
		Deadline: deadline,
		Role:     role,
	})), nil
}

func progress(id types.ID) *types.Error {
	origin, failure := wire.Take(process.Origin())

	if failure != nil {
		return failure
	}

	found, failure := watches.Owned(string(origin.Process), string(id))

	if failure != nil {
		return failure
	}

	deadline, late := values.Deadline(uint64(origin.Tick), found.Interval)

	if late.Failed {
		return wire.Refusal(late)
	}

	found.Deadline = deadline
	watches.Keep(string(id), found)

	return nil
}

func unwatch(id types.ID) *types.Error {
	origin, failure := wire.Take(process.Origin())

	if failure != nil {
		return failure
	}

	if _, failure := watches.Owned(string(origin.Process), string(id)); failure != nil {
		return failure
	}

	watches.Drop(string(id))

	return nil
}

func investigate() *types.Error {
	origin, failure := wire.Take(process.Origin())

	if failure != nil {
		return failure
	}

	var reported *types.Error

	for _, found := range watches.Due(uint64(origin.Tick)) {
		_, failure := wire.Take(journal.Record("supervisor", examine(found)))

		if reported == nil {
			reported = failure
		}
	}

	return reported
}

func init() {
	service.Exports.Watch = contracts.Serve3(
		func(interval types.Amount, target types.ID, role cm.Option[types.Contract]) wire.Named {
			return wire.Answer[wire.Named](watch(interval, target, role))
		},
	)

	service.Exports.Progress = contracts.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(progress(id))
	})

	service.Exports.Unwatch = contracts.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(unwatch(id))
	})

	service.Exports.Investigate = contracts.Serve0(func() wire.Unit {
		return wire.Done(investigate())
	})
}
