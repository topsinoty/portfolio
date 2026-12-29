package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	control "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/types"
)

type (
	taken    = cm.Result[control.OptionListU8Shape, cm.Option[cm.List[uint8]], types.Error]
	progress = cm.Result[control.ErrorShape, bool, types.Error]
	received = cm.Result[control.OptionAskedShape, cm.Option[control.Asked], types.Error]
)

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

func halt(epoch types.ID) wire.Unit {
	return wire.Done(service.Halt(string(epoch)))
}

func run(budget types.Amount) progress {
	ready, err := service.Run(uint64(budget))

	return wire.Answer[progress](ready, err)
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
		Module:  string(module),
		Profile: string(profile),
		Image:   image.Slice(),
		Limits:  wire.FromLimits(limits),
		Needs:   wire.FromNeeds(needs),
		Roles:   wire.Names(roles),
	}))
}

func grant(right types.Right) wire.Named[types.ID] {
	return wire.Identified[types.ID](service.Grant(values.Right{
		Action:  string(right.Action),
		Subject: string(right.Subject),
		Target:  string(right.Target),
	}))
}

func revoke(grant types.ID) wire.Unit {
	return wire.Done(service.Revoke(string(grant)))
}

func reserve(amount types.Amount, process types.ProcessID, resource types.ID) wire.Named[types.ID] {
	return wire.Identified[types.ID](service.Reserve(string(process), string(resource), uint64(amount)))
}

func release(lease types.ID) wire.Unit {
	return wire.Done(service.Release(string(lease)))
}

func link(alias types.ID, consumer types.ProcessID, contract types.Contract, provider types.ID) wire.Unit {
	return wire.Done(service.Link(
		string(consumer),
		string(provider),
		string(alias),
		wire.FromContract(contract),
	))
}

func unlink(alias types.ID, consumer types.ProcessID) wire.Unit {
	return wire.Done(service.Unlink(string(consumer), string(alias)))
}

func retarget(from types.ProcessID, to types.ID) wire.Unit {
	return wire.Done(service.Retarget(string(from), string(to)))
}

func invoke(
	operation types.ID,
	payload cm.List[uint8],
	provider types.ProcessID,
	called types.ID,
) wire.Named[types.ID] {
	return wire.Identified[types.ID](service.Invoke(
		string(provider),
		values.Request{
			Service:   string(called),
			Operation: string(operation),
			Payload:   payload.Slice(),
		},
	))
}

func take(call types.ID) taken {
	outcome, finished, err := service.Take(string(call))
	found := cm.None[cm.List[uint8]]()

	if finished {
		found = cm.Some(cm.ToList(outcome))
	}

	return wire.Answer[taken](found, err)
}

func abandon(call types.ID) wire.Unit {
	return wire.Done(service.Abandon(string(call)))
}

func receive() received {
	asked, waiting, err := service.Receive()
	found := cm.None[control.Asked]()

	if waiting {
		found = cm.Some(control.Asked{
			Call:      types.ID(asked.Call),
			Caller:    types.ProcessID(asked.Caller),
			Service:   types.ID(asked.Service),
			Operation: types.ID(asked.Operation),
			Payload:   cm.ToList(asked.Payload),
		})
	}

	return wire.Answer[received](found, err)
}

func answer(call types.ID, outcome cm.List[uint8]) wire.Unit {
	return wire.Done(service.Answer(string(call), outcome.Slice()))
}

func forward(call types.ID, target types.ProcessID) wire.Unit {
	return wire.Done(service.Forward(string(call), string(target)))
}
