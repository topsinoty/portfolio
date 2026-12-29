package adapters

import (
	"go.bytecodealliance.org/cm"

	"github.com/topsinoty/topsi-lib/go/types"
	"github.com/topsinoty/topsi-lib/go/values"
	"github.com/topsinoty/topsi-lib/go/wire"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/os/share/contracts/call/kernel"
	"topsinoty.com/os/share/contracts/call/platform"
	"topsinoty.com/os/share/contracts/call/policy"
	"topsinoty.com/os/share/contracts/call/process"
)

type System struct{}

func (System) Probe() (core.Probed, error) {
	found, err := wire.Take(platform.Probe())

	return core.Probed{
		Profiles:   wire.Names(found.Profiles),
		Facilities: wire.Names(found.Facilities),
		Bounds: core.Bounds{
			InterruptTicks:  uint64(found.Bounds.InterruptTicks),
			Limits:          fromLimits(found.Bounds.Limits),
			MaxPayloadBytes: wire.Counted(found.Bounds.MaxPayloadBytes),
			TicksPerSecond:  uint64(found.Bounds.TicksPerSecond),
			TransitionTicks: uint64(found.Bounds.TransitionTicks),
		},
	}, err
}

func (System) Now() (uint64, error) {
	tick, err := wire.Take(platform.Now())

	return uint64(tick), err
}

func (System) Initialize(epoch, policy string, capacity core.Capacity) error {
	return wire.Ended(kernel.Initialize(kernel.Capacity{
		Limits:           toLimits(capacity.Limits),
		MemoryBytes:      types.Amount(capacity.MemoryBytes),
		Threads:          types.Amount(capacity.Threads),
		OutstandingCalls: types.Amount(capacity.OutstandingCalls),
		Leases:           types.Amount(capacity.Leases),
		ControlThreads:   types.Amount(capacity.ControlThreads),
		Queue:            types.Amount(capacity.Queue),
		MaxPayloadBytes:  types.Amount(capacity.MaxPayloadBytes),
		Budget:           types.Amount(capacity.Budget),
	}, types.ID(epoch), types.ID(policy)))
}

func (System) Halt(epoch string) error {
	return wire.Ended(kernel.Halt(types.ID(epoch)))
}

func (System) Run(budget uint64) (bool, error) {
	return wire.Take(kernel.Run(types.Amount(budget)))
}

func (System) Stage(staged loader.Staged) error {
	return wire.Ended(kernel.Stage(
		kernel.Image{
			Bundles:  kernel.Bundles(cm.ToList(wire.Each(staged.Image.Bundles, cm.ToList[[]byte]))),
			Contents: cm.ToList(staged.Image.Contents),
			Profile:  types.ID(staged.Image.Profile),
		},
		toLimits(staged.Limits),
		types.ModuleID(staged.Module),
		toNeeds(staged.Needs),
		wire.Ids(staged.Roles),
	))
}

func (System) Check(rules []loader.Rule, roles []string, target, action string) error {
	return wire.Ended(policy.Check(types.ID(action), wire.Ids(roles), toRules(rules), types.ID(target)))
}

func (System) Grant(right loader.Right) (string, error) {
	return wire.ID(kernel.Grant(kernel.Right{
		Action:  types.ID(right.Action),
		Subject: types.ProcessID(right.Subject),
		Target:  types.ID(right.Target),
	}))
}

func (System) Link(consumer, provider, alias string, contract values.Contract) error {
	return wire.Ended(
		kernel.Link(types.ID(alias), types.ProcessID(consumer), wire.ToContract(contract), toProvider(provider)),
	)
}

func (System) Retarget(from, to string) error {
	return wire.Ended(kernel.Retarget(types.ProcessID(from), toSuccessor(to)))
}

func (System) Invoke(provider string, request loader.Request) (string, error) {
	return wire.ID(kernel.Invoke(
		types.ID(request.Operation),
		cm.ToList(request.Payload),
		types.ProcessID(provider),
		types.ID(request.Service),
	))
}

func (System) Take(call string) ([]byte, bool, error) {
	taken, err := wire.Take(kernel.Take(types.ID(call)))
	outcome := taken.Value()

	return outcome.Slice(), !taken.None(), err
}

func (System) Abandon(call string) error {
	return wire.Ended(kernel.Abandon(types.ID(call)))
}

func (System) Receive() (loader.Asked, bool, error) {
	waiting, err := wire.Take(kernel.Receive())
	found := waiting.Value()

	request := loader.Request{
		Service:   string(found.Service),
		Operation: string(found.Operation),
		Payload:   found.Payload.Slice(),
	}

	return loader.Asked{
		Call:    string(found.Call),
		Caller:  string(found.Caller),
		Request: request,
	}, !waiting.None(), err
}

func (System) Answer(call string, outcome []byte) error {
	return wire.Ended(kernel.Answer(types.ID(call), cm.ToList(outcome)))
}

func (System) Forward(call, target string) error {
	return wire.Ended(kernel.Forward(types.ID(call), types.ProcessID(target)))
}

func (System) Spawn(module string) (started, thread string, err error) {
	spawned, err := wire.Take(process.Spawn(types.ModuleID(module)))

	return string(spawned.Process), string(spawned.Thread), err
}

func (System) Inspect(target string) (loader.State, error) {
	state, err := wire.Take(process.Inspect(types.ID(target)))

	if err != nil {
		return loader.Terminated, err
	}

	return loader.State(state), nil
}

func (System) Resume(target string) error {
	return wire.Ended(process.Resume(types.ID(target)))
}

func (System) Suspend(target string) error {
	return wire.Ended(process.Suspend(types.ID(target)))
}

func (System) Wait(target string) (loader.Ended, error) {
	waited, err := wire.Take(process.Wait(types.ProcessID(target)))

	return loader.Ended{End: loader.End(waited.End), Code: waited.Code.Some()}, err
}

func (System) Kill(target string) error {
	return wire.Ended(process.Kill(types.ProcessID(target)))
}

func toProvider(provider string) kernel.Provider {
	switch provider {
	case loader.KernelProvider:
		return kernel.ProviderKernel()
	case loader.LoaderProvider:
		return kernel.ProviderLoader()
	case loader.PlatformProvider:
		return kernel.ProviderPlatform()
	case loader.ProgramsProvider:
		return kernel.ProviderPrograms()
	case loader.AbsentProvider:
		return kernel.ProviderAbsent()
	}

	return kernel.ProviderProcess(types.ProcessID(provider))
}

func toSuccessor(process string) cm.Option[types.ProcessID] {
	if process == loader.AbsentProvider {
		return cm.None[types.ProcessID]()
	}

	return cm.Some(types.ProcessID(process))
}
