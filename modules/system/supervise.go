//go:build tinygo.wasm

package main

import (
	"fmt"
	"strings"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/system/build/gen/os/journal/journal"
	"topsinoty.com/modules/system/build/gen/os/loader/loader"
	"topsinoty.com/modules/system/build/gen/os/process/process"
	"topsinoty.com/modules/system/build/gen/os/supervisor/supervisor"
	"topsinoty.com/modules/system/build/gen/os/types/types"
)

type (
	watchOutcome = cm.Result[string, types.ID, types.Error]
	doneOutcome  = cm.Result[types.Error, struct{}, types.Error]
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

func examine(found watch) string {
	target := types.ID(found.target)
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
		return fmt.Sprintf("%s missed its deadline while %s; stop requested: %t; cleanup unconfirmed (%s), so it is not restarted", target, state, stopped, described(*failure))
	}
	return fmt.Sprintf("%s missed its deadline while %s; ended %s; %s", target, state, waited.OK().End, restart(found.role))
}

func observe(interval types.Amount, target types.ID, role cm.Option[types.Contract]) watchOutcome {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[watchOutcome](*failure)
	}
	caller := origin.OK().Process
	if caller != target {
		return cm.Err[watchOutcome](*rejected(types.ReasonDenied))
	}
	ends, failure := deadline(uint64(origin.OK().Tick), uint64(interval))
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
			return cm.Err[watchOutcome](*rejected(types.ReasonDenied))
		}
	}
	id := add(watch{target: string(caller), interval: uint64(interval), deadline: ends, role: role})
	return cm.OK[watchOutcome](types.ID(id))
}

func progress(id types.ID) doneOutcome {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	found, failure := owned(string(origin.OK().Process), string(id))
	if failure == nil {
		found.deadline, failure = deadline(uint64(origin.OK().Tick), found.interval)
	}
	if failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	live[string(id)] = found
	return cm.OK[doneOutcome](struct{}{})
}

func unwatch(id types.ID) doneOutcome {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	if _, failure := owned(string(origin.OK().Process), string(id)); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	delete(live, string(id))
	return cm.OK[doneOutcome](struct{}{})
}

func investigate() doneOutcome {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[doneOutcome](*failure)
	}
	stamped := origin.OK()
	reported := cm.OK[doneOutcome](struct{}{})
	for _, found := range due(uint64(stamped.Tick)) {
		recorded := record(journal.ID("supervisor"), examine(found))
		if !reported.IsErr() {
			reported = recorded
		}
	}
	return reported
}

func init() {
	supervisor.Exports.Watch = contracts.Serve3(observe)
	supervisor.Exports.Progress = contracts.Serve1(progress)
	supervisor.Exports.Unwatch = contracts.Serve1(unwatch)
	supervisor.Exports.Investigate = contracts.Serve0(investigate)
}
