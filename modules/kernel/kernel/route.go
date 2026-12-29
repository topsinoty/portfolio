package kernel

import "topsinoty.com/modules/contracts/values"

func (epoch *Epoch) Route(
	consumer, thread, alias, operation string,
	payload []byte,
	platform Platform,
) error {
	link, err := epoch.admit(consumer, alias, operation, payload)

	if err != nil {
		return epoch.wake(thread, values.Encoded(err), platform)
	}

	provider := link.Provider
	request := values.Request{
		Service:   link.Contract.Service,
		Operation: operation,
		Payload:   payload,
	}

	switch provider {
	case values.AbsentProvider:
		return epoch.wake(thread, values.Encoded(values.Missing), platform)

	case values.PlatformProvider:
		result, err := platform.Access(request.Service, operation, payload)

		if err != nil {
			result = values.Encoded(err)
		}

		return epoch.wake(thread, result, platform)

	case values.KernelProvider:
		epoch.waitOn(thread)

		result := epoch.serve(Caller{Process: consumer}, thread, request, platform)

		return epoch.wake(thread, result, platform)

	case values.LoaderProvider:
		epoch.waitOn(thread)
		epoch.awaiting[thread] = true
		epoch.asked = append(epoch.asked, values.Asked{
			Call:    thread,
			Caller:  consumer,
			Request: request,
		})

		return nil
	}

	if epoch.congested(consumer, provider) {
		return epoch.wake(thread, values.Encoded(values.Busy), platform)
	}

	call := Call{Consumer: consumer, Alias: alias, CallerThread: thread, Provider: provider}

	if _, err := epoch.deliver(call, request, platform); err != nil {
		return epoch.wake(thread, values.Encoded(err), platform)
	}

	epoch.waitOn(thread)

	return nil
}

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

func (epoch *Epoch) congested(consumer, provider string) bool {
	pending := 0
	outstanding := 0

	for _, call := range epoch.Calls {
		if call.Provider == provider {
			pending++
		}

		if call.Consumer == consumer {
			outstanding++
		}
	}

	limit := epoch.Processes[consumer].Limits.OutstandingCalls

	return pending >= epoch.Capacity.Queue || outstanding >= limit
}
