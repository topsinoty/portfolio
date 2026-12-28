//go:build tinygo.wasm

package main

import (
	"math"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/boot/build/gen/os/platform/platform"
	"topsinoty.com/modules/boot/build/gen/os/types/types"
	"topsinoty.com/modules/boot/kernel"
)

type host struct{}

func failed(found types.Error) kernel.Failure {
	if rejected := found.Rejected(); rejected != nil {
		return kernel.Rejected(kernel.Reason(rejected.Reason))
	}
	return kernel.Interrupted(kernel.Ending(found.Interrupted().Outcome))
}

func refusal(failure kernel.Failure) types.Error {
	if failure.Interrupted {
		return types.ErrorInterrupted(types.Interrupted{Outcome: types.Outcome(failure.Ending)})
	}
	return types.ErrorRejected(types.Rejected{Reason: types.Reason(failure.Reason)})
}

func counted(amount types.Amount) int {
	return int(min(amount, math.MaxInt))
}

func identities(ids types.Ids) []string {
	var found []string
	for _, id := range cm.List[types.ID](ids).Slice() {
		found = append(found, string(id))
	}
	return found
}

func optional(found cm.Option[types.ID]) string {
	if some := found.Some(); some != nil {
		return string(*some)
	}
	return ""
}

func (host) Probe() (kernel.Probed, kernel.Failure) {
	result := platform.Probe()
	if failure := result.Err(); failure != nil {
		return kernel.Probed{}, failed(*failure)
	}
	found := result.OK()
	bounds, limits := found.Bounds, found.Bounds.Limits
	return kernel.Probed{
		Profiles:   identities(found.Profiles),
		Facilities: identities(found.Facilities),
		Bounds: kernel.Bounds{
			InterruptTicks:  uint64(bounds.InterruptTicks),
			Limits:          kernel.Limits{MemoryBytes: uint64(limits.MemoryBytes), Threads: counted(limits.Threads), OutstandingCalls: counted(limits.OutstandingCalls)},
			MaxPayloadBytes: counted(bounds.MaxPayloadBytes),
			TicksPerSecond:  uint64(bounds.TicksPerSecond),
			TransitionTicks: uint64(bounds.TransitionTicks),
		},
	}, kernel.Failure{}
}

func (host) Prepare(profile string, image []byte) (string, kernel.Failure) {
	result := platform.Prepare(cm.ToList(image), types.ID(profile))
	if failure := result.Err(); failure != nil {
		return "", failed(*failure)
	}
	return string(*result.OK()), kernel.Failure{}
}

func (host) Dispatch(domain, thread string, budget uint64) (kernel.Dispatched, kernel.Failure) {
	result := platform.Dispatch(types.Amount(budget), types.ID(domain), types.ID(thread))
	if failure := result.Err(); failure != nil {
		return kernel.Dispatched{}, failed(*failure)
	}
	found := result.OK()
	return kernel.Dispatched{Cause: kernel.Cause(found.Cause), Code: found.ExitCode.Some()}, kernel.Failure{}
}

func (host) Receive(domain, thread string) (kernel.Received, kernel.Failure) {
	result := platform.Receive(types.ID(domain), types.ID(thread))
	if failure := result.Err(); failure != nil {
		return kernel.Received{}, failed(*failure)
	}
	found := result.OK()
	return kernel.Received{Alias: optional(found.Alias), Operation: optional(found.Operation), Payload: found.Payload.Slice()}, kernel.Failure{}
}

func (host) Transfer(domain, thread, entry string, payload []byte) kernel.Failure {
	named := cm.None[types.ID]()
	if entry != "" {
		named = cm.Some(types.ID(entry))
	}
	result := platform.Transfer(types.ID(domain), named, cm.ToList(payload), types.ID(thread))
	if failure := result.Err(); failure != nil {
		return failed(*failure)
	}
	return kernel.Failure{}
}

func (host) Interrupt(domain string) kernel.Failure {
	result := platform.Interrupt(types.ID(domain))
	if failure := result.Err(); failure != nil {
		return failed(*failure)
	}
	return kernel.Failure{}
}

func (host) Discard(domain string) kernel.Failure {
	result := platform.Discard(types.ID(domain))
	if failure := result.Err(); failure != nil {
		return failed(*failure)
	}
	return kernel.Failure{}
}

func (host) Now() (uint64, kernel.Failure) {
	result := platform.Now()
	if failure := result.Err(); failure != nil {
		return 0, failed(*failure)
	}
	return uint64(*result.OK()), kernel.Failure{}
}

func (host) Access(facility, operation string, payload []byte) ([]byte, kernel.Failure) {
	result := platform.Access(types.ID(facility), types.ID(operation), cm.ToList(payload))
	if failure := result.Err(); failure != nil {
		return []byte{}, failed(*failure)
	}
	return result.OK().Slice(), kernel.Failure{}
}
