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
	return wire.Done(service.Initialize(string(epoch), string(policy), values.Capacity{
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
	module types.ModuleID,
	needs types.Needs,
	profile types.ID,
	roles types.Ids,
) wire.Unit {
	return wire.Done(service.Stage(values.Staged{
		Module: string(module), Profile: string(profile), Image: image.Slice(),
		Limits: wire.FromLimits(limits), Needs: wire.FromNeeds(needs), Roles: wire.Names(roles),
	}))
}

func grant(right types.Right) wire.Named[types.ID] {
	return wire.Identified[types.ID](service.Grant(values.Right{
		Action:  string(right.Action),
		Subject: string(right.Subject),
		Target:  string(right.Target),
	}))
}

func invoke(operation types.ID, payload cm.List[uint8], provider types.ProcessID, called types.ID) wire.Named[types.ID] {
	return wire.Identified[types.ID](service.Invoke(
		string(provider),
		values.Request{
			Service:   string(called),
			Operation: string(operation),
			Payload:   payload.Slice(),
		},
	))
}

func run(budget types.Amount) progress {
	ready, err := service.Run(uint64(budget))

	return wire.Answer[progress](ready, err)
}

func take(call types.ID) taken {
	outcome, finished, err := service.Take(string(call))

	found := cm.None[cm.List[uint8]]()

	if finished {
		found = cm.Some(cm.ToList(outcome))
	}

	return wire.Answer[taken](found, err)
}

func receive() received {
	asked, waiting, err := service.Receive()

	found := cm.None[control.Asked]()

	if waiting {
		found = cm.Some(control.Asked{
			Call:      types.ID(asked.Call),
			Service:   types.ID(asked.Service),
			Operation: types.ID(asked.Operation),
			Payload:   cm.ToList(asked.Payload),
		})
	}

	return wire.Answer[received](found, err)
}

func link(alias types.ID, consumer types.ProcessID, contract types.Contract, provider types.ID) wire.Unit {
	return wire.Done(
		service.Link(string(consumer), string(provider), string(alias), wire.FromContract(contract)),
	)
}

func init() {
	control.Exports.Initialize = contracts.Serve3(initialize)
	control.Exports.Halt = contracts.Serve1(func(epoch types.ID) wire.Unit {
		return wire.Done(service.Halt(string(epoch)))
	})

	control.Exports.Run = contracts.Serve1(run)
	control.Exports.Stage = contracts.Serve6(stage)
	control.Exports.Grant = contracts.Serve1(grant)
	control.Exports.Revoke = contracts.Serve1(func(grant types.ID) wire.Unit {
		return wire.Done(service.Revoke(string(grant)))
	})

	control.Exports.Reserve = contracts.Serve3(
		func(amount types.Amount, process types.ProcessID, resource types.ID) wire.Named[types.ID] {
			return wire.Identified[types.ID](service.Reserve(string(process), string(resource), uint64(amount)))
		},
	)

	control.Exports.Release = contracts.Serve1(func(lease types.ID) wire.Unit {
		return wire.Done(service.Release(string(lease)))
	})

	control.Exports.Link = contracts.Serve4(link)
	control.Exports.Unlink = contracts.Serve2(func(alias types.ID, consumer types.ProcessID) wire.Unit {
		return wire.Done(service.Unlink(string(consumer), string(alias)))
	})

	control.Exports.Retarget = contracts.Serve2(func(from types.ProcessID, to types.ID) wire.Unit {
		return wire.Done(service.Retarget(string(from), string(to)))
	})

	control.Exports.Invoke = contracts.Serve4(invoke)
	control.Exports.Take = contracts.Serve1(take)
	control.Exports.Abandon = contracts.Serve1(func(call types.ID) wire.Unit {
		return wire.Done(service.Abandon(string(call)))
	})

	control.Exports.Receive = contracts.Serve0(receive)
	control.Exports.Answer = contracts.Serve2(func(call types.ID, outcome cm.List[uint8]) wire.Unit {
		return wire.Done(service.Answer(string(call), outcome.Slice()))
	})

	control.Exports.Forward = contracts.Serve2(func(call types.ID, target types.ProcessID) wire.Unit {
		return wire.Done(service.Forward(string(call), string(target)))
	})
}
