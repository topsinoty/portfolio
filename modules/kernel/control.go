//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/kernel/kernel"
	control "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/types"
)

type (
	taken    = cm.Result[control.OptionListU8Shape, cm.Option[cm.List[uint8]], types.Error]
	progress = cm.Result[control.ErrorShape, bool, types.Error]
	received = cm.Result[control.OptionAskedShape, cm.Option[control.Asked], types.Error]
)

var service = &kernel.Service{Kernel: &kernel.Kernel{}, Platform: host{}}

func initialize(capacity control.Capacity, epoch, policy types.ID) wire.Unit {
	return wire.Finished(service.Initialize(string(epoch), string(policy), values.Capacity{
		Limits:           wire.FromLimits(capacity.Limits),
		MemoryBytes:      uint64(capacity.MemoryBytes),
		Threads:          wire.Counted(capacity.Threads),
		OutstandingCalls: wire.Counted(capacity.OutstandingCalls),
		Leases:           wire.Counted(capacity.Leases),
		ControlThreads:   wire.Counted(capacity.ControlThreads),
		Queue:            wire.Counted(capacity.Queue),
		MaxPayloadBytes:  wire.Counted(capacity.MaxPayloadBytes),
		Budget:           uint64(capacity.Budget),
	}))
}

func stage(
	image cm.List[uint8],
	limits types.Limits,
	module types.ID,
	needs types.Needs,
	profile types.ID,
	roles types.Ids,
) wire.Unit {
	return wire.Finished(service.Stage(values.Staged{
		Module: string(module), Profile: string(profile), Image: image.Slice(),
		Limits: wire.FromLimits(limits), Needs: wire.FromNeeds(needs), Roles: wire.Names(roles),
	}))
}

func grant(right types.Right) wire.Named {
	return wire.Identified(service.Grant(values.Right{
		Action:  string(right.Action),
		Subject: string(right.Subject),
		Target:  string(right.Target),
	}))
}

func invoke(operation types.ID, payload cm.List[uint8], provider, called types.ID) wire.Named {
	return wire.Identified(service.Invoke(
		string(provider),
		values.Request{
			Service:   string(called),
			Operation: string(operation),
			Payload:   payload.Slice(),
		},
	))
}

func run(budget types.Amount) progress {
	ready, failure := service.Run(uint64(budget))

	if failure.Failed {
		return cm.Err[progress](wire.Refusal(failure))
	}

	return cm.OK[progress](ready)
}

func take(call types.ID) taken {
	outcome, finished, failure := service.Take(string(call))

	switch {
	case failure.Failed:
		return cm.Err[taken](wire.Refusal(failure))
	case !finished:
		return cm.OK[taken](cm.None[cm.List[uint8]]())
	}

	return cm.OK[taken](cm.Some(cm.ToList(outcome)))
}

func receive() received {
	asked, waiting, failure := service.Receive()

	switch {
	case failure.Failed:
		return cm.Err[received](wire.Refusal(failure))
	case !waiting:
		return cm.OK[received](cm.None[control.Asked]())
	}

	return cm.OK[received](cm.Some(control.Asked{
		Call:      types.ID(asked.Call),
		Service:   types.ID(asked.Service),
		Operation: types.ID(asked.Operation),
		Payload:   cm.ToList(asked.Payload),
	}))
}

func link(alias, consumer types.ID, contract types.Contract, provider types.ID) wire.Unit {
	return wire.Finished(
		service.Link(string(consumer), string(provider), string(alias), wire.FromContract(contract)),
	)
}

func init() {
	control.Exports.Initialize = contracts.Serve3(initialize)
	control.Exports.Halt = contracts.Serve1(func(epoch types.ID) wire.Unit {
		return wire.Finished(service.Halt(string(epoch)))
	})

	control.Exports.Run = contracts.Serve1(run)
	control.Exports.Stage = contracts.Serve6(stage)
	control.Exports.Grant = contracts.Serve1(grant)
	control.Exports.Revoke = contracts.Serve1(func(grant types.ID) wire.Unit {
		return wire.Finished(service.Revoke(string(grant)))
	})

	control.Exports.Reserve = contracts.Serve3(
		func(amount types.Amount, process, resource types.ID) wire.Named {
			return wire.Identified(service.Reserve(string(process), string(resource), uint64(amount)))
		},
	)

	control.Exports.Release = contracts.Serve1(func(lease types.ID) wire.Unit {
		return wire.Finished(service.Release(string(lease)))
	})

	control.Exports.Link = contracts.Serve4(link)
	control.Exports.Unlink = contracts.Serve2(func(alias, consumer types.ID) wire.Unit {
		return wire.Finished(service.Unlink(string(consumer), string(alias)))
	})

	control.Exports.Retarget = contracts.Serve2(func(from, to types.ID) wire.Unit {
		return wire.Finished(service.Retarget(string(from), string(to)))
	})

	control.Exports.Invoke = contracts.Serve4(invoke)
	control.Exports.Take = contracts.Serve1(take)
	control.Exports.Abandon = contracts.Serve1(func(call types.ID) wire.Unit {
		return wire.Finished(service.Abandon(string(call)))
	})

	control.Exports.Receive = contracts.Serve0(receive)
	control.Exports.Answer = contracts.Serve2(func(call types.ID, outcome cm.List[uint8]) wire.Unit {
		return wire.Finished(service.Answer(string(call), outcome.Slice()))
	})

	control.Exports.Forward = contracts.Serve2(func(call, target types.ID) wire.Unit {
		return wire.Finished(service.Forward(string(call), string(target)))
	})
}
