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

	instance, err := wire.Take(loader.Require(*contract))

	if err != nil {
		return fmt.Sprintf("%s restart failed: %s", contract.Service, wire.Described(err))
	}

	return fmt.Sprintf("%s restarted as %s", contract.Service, instance)
}

func examine(found supervisor.Watch) string {
	target := types.ProcessID(found.Target)

	state, err := wire.Take(process.Inspect(types.ID(target)))

	if err != nil {
		return fmt.Sprintf(
			"%s missed its deadline and cannot be inspected: %s",
			target,
			wire.Described(err),
		)
	}

	stopped := state == types.StateTerminated

	if !stopped {
		stopped = halted(target)
	}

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
		restart(found.Role),
	)
}

func halted(target types.ProcessID) bool {
	if wire.Ended(process.Suspend(types.ID(target))) != nil {
		return false
	}

	return wire.Ended(process.Kill(target)) == nil
}

func fills(caller types.ProcessID, role types.Contract) error {
	instance, err := wire.Take(loader.Require(role))

	if err != nil {
		return err
	}

	filling, err := wire.Take(loader.Locate(instance))

	if err != nil {
		return err
	}

	if filling != caller {
		return values.Denied
	}

	return nil
}

func watch(interval types.Amount, target types.ProcessID, role cm.Option[types.Contract]) (types.ID, error) {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return "", err
	}

	if string(origin.Process) != string(target) {
		return "", values.Denied
	}

	deadline, err := values.Deadline(uint64(origin.Tick), uint64(interval))

	if err != nil {
		return "", err
	}

	if contract := role.Some(); contract != nil {
		if err := fills(target, *contract); err != nil {
			return "", err
		}
	}

	return types.ID(watches.Add(supervisor.Watch{
		Target:   string(target),
		Interval: uint64(interval),
		Deadline: deadline,
		Role:     role,
	})), nil
}

func progress(id types.ID) error {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return err
	}

	found, err := watches.Owned(string(origin.Process), string(id))

	if err != nil {
		return err
	}

	deadline, err := values.Deadline(uint64(origin.Tick), found.Interval)

	if err != nil {
		return err
	}

	found.Deadline = deadline
	watches.Keep(string(id), found)

	return nil
}

func unwatch(id types.ID) error {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return err
	}

	if _, err := watches.Owned(string(origin.Process), string(id)); err != nil {
		return err
	}

	watches.Drop(string(id))

	return nil
}

func investigate() error {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return err
	}

	var reported error

	for _, found := range watches.Due(uint64(origin.Tick)) {
		_, err := wire.Take(journal.Record("supervisor", examine(found)))

		if reported == nil {
			reported = err
		}
	}

	return reported
}

func init() {
	service.Exports.Watch = contracts.Serve3(
		func(interval types.Amount, target types.ProcessID, role cm.Option[types.Contract]) wire.Named[types.ID] {
			return wire.Answer[wire.Named[types.ID]](watch(interval, target, role))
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
