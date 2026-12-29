package kernel

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) admit(consumer, alias, operation string, payload []byte) (*Link, error) {
	link, known := epoch.Links[Route{Consumer: consumer, Alias: alias}]

	switch {
	case !known || !epoch.Holds(consumer, link.Contract.Service, operation):
		return link, values.Denied
	case len(payload) > epoch.Capacity.MaxPayloadBytes:
		return link, values.Exhausted
	}

	return link, nil
}

func (epoch *Epoch) Route(
	consumer, thread, alias, operation string,
	payload []byte,
	platform Platform,
) error {
	link, err := epoch.admit(consumer, alias, operation, payload)

	if err != nil {
		return epoch.Answer(thread, values.Encoded(err), platform)
	}

	provider := link.Provider
	request := values.Request{
		Service:   link.Contract.Service,
		Operation: operation,
		Payload:   payload,
	}

	switch provider {
	case values.AbsentProvider:
		return epoch.Answer(thread, values.Encoded(values.Missing), platform)
	case values.PlatformProvider:
		result, err := platform.Access(request.Service, operation, payload)

		if err != nil {
			result = values.Encoded(err)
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

		return nil
	}

	if epoch.congested(consumer, provider) {
		return epoch.Answer(thread, values.Encoded(values.Busy), platform)
	}

	if _, err := epoch.deliver(consumer, thread, provider, request, platform); err != nil {
		return epoch.Answer(thread, values.Encoded(err), platform)
	}

	epoch.waitOn(thread)

	return nil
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

func (epoch *Epoch) Answer(thread string, payload []byte, platform Platform) error {
	found, known := epoch.Threads[thread]

	if !known || found.State == values.Terminated {
		return nil
	}

	found.Waiting = false

	if err := platform.Transfer(epoch.domain(found.Process), thread, "", payload); err != nil {
		return epoch.End(found.Process, values.Faulted, platform)
	}

	epoch.settle()

	return nil
}

type Stamp struct {
	Process string
	Tick    uint64
	Roles   []string
}

func (epoch *Epoch) Origin(thread string) (Stamp, error) {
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

			return found, nil
		}
	}

	return Stamp{}, values.Missing
}

func (epoch *Epoch) failCallsTo(provider string, platform Platform) error {
	for _, id := range slices.Sorted(maps.Keys(epoch.Calls)) {
		call, known := epoch.Calls[id]

		if !known || call.Provider != provider {
			continue
		}

		delete(epoch.Calls, id)

		var err error = values.Closed

		if call.Delivered {
			err = values.Unknown
		}

		if failed := epoch.fail(id, call, err, platform); failed != nil {
			return failed
		}
	}

	return nil
}

func (epoch *Epoch) closeLink(route Route, platform Platform) error {
	link := epoch.Links[route]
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

		closed := values.Encoded(values.Closed)

		if err := epoch.Answer(call.CallerThread, closed, platform); err != nil {
			return err
		}
	}

	return nil
}
