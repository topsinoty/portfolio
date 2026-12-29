//go:build tinygo.wasm

package main

import (
	"fmt"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/supervisor/supervisor"
	"topsinoty.com/os/share/contracts/call/journal"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/process"
	service "topsinoty.com/os/share/contracts/provide/supervisor"
	"topsinoty.com/os/share/contracts/types"
)

type (
	watchOutcome = cm.Result[string, types.ID, types.Error]
	doneOutcome  = cm.Result[types.Error, struct{}, types.Error]
)

const restarts uint64 = 3

var (
	watches   supervisor.Watches
	restarted = map[types.Contract]uint64{}
)

func described(failure types.Error) string {
	if refusal := failure.Rejected(); refusal != nil {
		return "refused " + strings.ToUpper(refusal.Reason.String())
	}

	return "interrupted " + strings.ToUpper(failure.Interrupted().Outcome.String())
}

func restart(role cm.Option[types.Contract]) string {
	contract := role.Some()

	if contract == nil {
		return "no role to restart"
	}

	if restarted[*contract] >= restarts {
		return fmt.Sprintf("%s not restarted: %d restarts used", contract.Service, restarts)
	}

	restarted[*contract]++

	required := loader.Require(*contract)

	if failure := required.Err(); failure != nil {
		return fmt.Sprintf("%s restart failed: %s", contract.Service, described(*failure))
	}

	return fmt.Sprintf("%s restarted as %s", contract.Service, *required.OK())
}

func examine(found supervisor.Watch) string {
	target := types.ID(found.Target)

	inspected := process.Inspect(target)

	if failure := inspected.Err(); failure != nil {
		return fmt.Sprintf("%s missed its deadline and cannot be inspected: %s", target, described(*failure))
	}

	state := *inspected.OK()

	stopped := state == types.StateTerminated

	if !stopped {
		suspended := process.Suspend(target)

		killed := suspended

		if !suspended.IsErr() {
			killed = process.Kill(target)
		}

		stopped = !killed.IsErr()
	}

	waited := process.Wait(target)

	if failure := waited.Err(); failure != nil {
		return fmt.Sprintf(
			"%s missed its deadline while %s; stop requested: %t; cleanup unconfirmed (%s), so it is not restarted",
			target,
			state,
			stopped,
			described(*failure),
		)
	}

	return fmt.Sprintf(
		"%s missed its deadline while %s; ended %s; %s",
		target,
		state,
		waited.OK().End,
		restart(found.Role),
	)
}

func observe(interval types.Amount, target types.ID, role cm.Option[types.Contract]) watchOutcome {
	origin := process.Origin()

	if failure := origin.Err(); failure != nil {
		return cm.Err[watchOutcome](*failure)
	}

	caller := origin.OK().Process

	if caller != target {
		return cm.Err[watchOutcome](*wire.Rejected(types.ReasonDenied))
	}

	ends, failure := supervisor.Deadline(uint64(origin.OK().Tick), uint64(interval))

	if failure != nil {
		return cm.Err[watchOutcome](*failure)
	}

	if contract := role.Some(); contract != nil {
		required := loader.Require(*contract)

		if failure := required.Err(); failure != nil {
			return cm.Err[watchOutcome](*failure)
		}

		located := loader.Locate(*required.OK())

		if failure := located.Err(); failure != nil {
			return cm.Err[watchOutcome](*failure)
		}

		if *located.OK() != caller {
			return cm.Err[watchOutcome](*wire.Rejected(types.ReasonDenied))
		}
	}

	id := watches.Add(supervisor.Watch{
		Target:   string(caller),
		Interval: uint64(interval),
		Deadline: ends,
		Role:     role,
	})

	return cm.OK[watchOutcome](types.ID(id))
}

func progress(id types.ID) doneOutcome {
	origin := process.Origin()

	if failure := origin.Err(); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}

	found, failure := watches.Owned(string(origin.OK().Process), string(id))

	if failure == nil {
		found.Deadline, failure = supervisor.Deadline(uint64(origin.OK().Tick), found.Interval)
	}

	if failure != nil {
		return cm.Err[doneOutcome](*failure)
	}

	watches.Keep(string(id), found)

	return cm.OK[doneOutcome](struct{}{})
}

func unwatch(id types.ID) doneOutcome {
	origin := process.Origin()

	if failure := origin.Err(); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}

	if _, failure := watches.Owned(string(origin.OK().Process), string(id)); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}

	watches.Drop(string(id))

	return cm.OK[doneOutcome](struct{}{})
}

func investigate() doneOutcome {
	origin := process.Origin()

	if failure := origin.Err(); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}

	reported := cm.OK[doneOutcome](struct{}{})

	for _, found := range watches.Due(uint64(origin.OK().Tick)) {
		recorded := journal.Record("supervisor", examine(found))

		if !reported.IsErr() {
			reported = recorded
		}
	}

	return reported
}

func init() {
	service.Exports.Watch = contracts.Serve3(observe)
	service.Exports.Progress = contracts.Serve1(progress)
	service.Exports.Unwatch = contracts.Serve1(unwatch)
	service.Exports.Investigate = contracts.Serve0(investigate)
}
