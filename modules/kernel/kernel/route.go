package kernel

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) admit(consumer, alias, operation string, payload []byte) (*Link, values.Failure) {
	link, known := epoch.Links[Route{Consumer: consumer, Alias: alias}]

	switch {
	case !known || !epoch.Holds(consumer, link.Contract.Service, operation):
		return link, values.Rejected(values.Denied)
	case len(payload) > epoch.Capacity.MaxPayloadBytes:
		return link, values.Rejected(values.Exhausted)
	}

	return link, values.Failure{}
}

func (epoch *Epoch) Route(
	consumer, thread, alias, operation string,
	payload []byte,
	platform Platform,
) values.Failure {
	link, failure := epoch.admit(consumer, alias, operation, payload)

	if failure.Failed {
		return epoch.Answer(thread, values.Encoded(failure), platform)
	}

	provider := link.Provider
	request := values.Request{
		Service:   link.Contract.Service,
		Operation: operation,
		Payload:   payload,
	}

	switch provider {
	case values.AbsentProvider:
		return epoch.Answer(thread, values.Encoded(values.Rejected(values.Missing)), platform)
	case values.PlatformProvider:
		result, failure := platform.Access(request.Service, operation, payload)

		if failure.Failed {
			result = values.Encoded(failure)
		}

		return epoch.Answer(thread, result, platform)
	case values.KernelProvider:
		epoch.waitOn(thread)

		return epoch.Answer(
			thread,
			epoch.serve(Caller{Process: consumer}, thread, request, platform),
			platform,
		)
	case values.LoaderProvider:
		epoch.waitOn(thread)
		epoch.awaiting[thread] = true
		epoch.asked = append(epoch.asked, values.Asked{Call: thread, Request: request})

		return values.Failure{}
	}

	if epoch.congested(consumer, provider) {
		return epoch.Answer(thread, values.Encoded(values.Rejected(values.Busy)), platform)
	}

	if _, failure := epoch.deliver(consumer, thread, provider, request, platform); failure.Failed {
		return epoch.Answer(thread, values.Encoded(failure), platform)
	}

	epoch.waitOn(thread)

	return values.Failure{}
}

func (epoch *Epoch) congested(consumer, provider string) bool {
	pending := 0
	outstanding := 0
	limit := 0

	for _, call := range epoch.Calls {
		if call.Provider == provider {
			pending++
		}

		if call.Consumer == consumer {
			outstanding++
		}
	}

	if owner, known := epoch.Processes[consumer]; known {
		limit = owner.Limits.OutstandingCalls
	}

	return pending >= epoch.Capacity.Queue || outstanding >= limit
}

func (epoch *Epoch) waitOn(thread string) {
	if found, known := epoch.Threads[thread]; known {
		found.Waiting = true
	}

	epoch.settle()
}

func (epoch *Epoch) Answer(thread string, payload []byte, platform Platform) values.Failure {
	found, known := epoch.Threads[thread]

	if !known || found.State == values.Terminated {
		return values.Failure{}
	}

	found.Waiting = false

	if failure := platform.Transfer(epoch.domain(found.Process), thread, "", payload); failure.Failed {
		return epoch.End(found.Process, values.Faulted, platform)
	}

	epoch.settle()

	return values.Failure{}
}

type Stamp struct {
	Process string
	Tick    uint64
	Roles   []string
}

func (epoch *Epoch) Origin(thread string) (Stamp, values.Failure) {
	for _, id := range slices.Sorted(maps.Keys(epoch.Calls)) {
		if call := epoch.Calls[id]; call.Handler == thread {
			found := Stamp{
				Process: call.Consumer,
				Tick:    call.Tick,
				Roles:   []string{},
			}

			if caller, known := epoch.Processes[call.Consumer]; known {
				found.Roles = append(found.Roles, caller.Roles...)
			}

			return found, values.Failure{}
		}
	}

	return Stamp{}, values.Rejected(values.Missing)
}

func (epoch *Epoch) failCallsTo(provider string, platform Platform) values.Failure {
	for _, id := range slices.Sorted(maps.Keys(epoch.Calls)) {
		call, known := epoch.Calls[id]

		if !known || call.Provider != provider {
			continue
		}

		delete(epoch.Calls, id)

		failure := values.Rejected(values.Closed)

		if call.Delivered {
			failure = values.Interrupted(values.Unknown)
		}

		if failed := epoch.fail(id, call, failure, platform); failed.Failed {
			return failed
		}
	}

	return values.Failure{}
}

func (epoch *Epoch) closeLink(route Route, platform Platform) values.Failure {
	link, known := epoch.Links[route]

	if !known {
		return values.Failure{}
	}

	delete(epoch.Links, route)

	for _, id := range slices.Sorted(maps.Keys(epoch.Calls)) {
		call, live := epoch.Calls[id]

		if !live || call.Consumer != route.Consumer || call.Provider != link.Provider || call.Delivered {
			continue
		}

		delete(epoch.Calls, id)

		if handler, found := epoch.Threads[call.Handler]; found {
			handler.State = values.Terminated
		}

		closed := values.Encoded(values.Rejected(values.Closed))

		if failure := epoch.Answer(call.CallerThread, closed, platform); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}
