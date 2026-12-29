package core

import (
	"strings"

	"topsinoty.com/modules/contracts/values"
)

const bootloader = "controller"

func (epoch *Epoch) Invoke(provider string, request values.Request) (string, error) {
	if provider == values.LoaderProvider {
		return "", values.Missing
	}

	if len(request.Payload) > epoch.capacity.MaxPayloadBytes {
		return "", values.Exhausted
	}

	return epoch.accept(call{consumer: bootloader, provider: provider, request: request})
}

func (epoch *Epoch) answerTrap(caller process, thread string) error {
	epoch.processes.setWaiting(thread, true)

	trapped, err := epoch.platform.Trapped(caller.domain, thread)

	if err != nil {
		return epoch.end(caller.id, values.Ended{End: values.Faulted})
	}

	link, err := epoch.authorize(caller.id, trapped)

	if err != nil {
		return epoch.wake(thread, values.Encoded(err))
	}

	request := values.Request{
		Service:   link.service,
		Operation: trapped.Operation,
		Payload:   trapped.Payload,
	}

	switch link.provider {
	case values.AbsentProvider:
		return epoch.wake(thread, values.Encoded(values.Missing))

	case values.PlatformProvider:
		return epoch.wake(thread, epoch.access(request))

	case values.KernelProvider:
		requester := Requester{epoch: epoch, process: caller.id, thread: thread}
		return epoch.wake(thread, epoch.requests.Serve(requester, request))
	}

	if epoch.isCongested(caller, link.provider) {
		return epoch.wake(thread, values.Encoded(values.Busy))
	}

	_, err = epoch.accept(call{
		consumer:     caller.id,
		roles:        caller.roles,
		alias:        trapped.Alias,
		callerThread: thread,
		provider:     link.provider,
		request:      request,
	})

	if err != nil {
		return epoch.wake(thread, values.Encoded(err))
	}

	return nil
}

func (epoch *Epoch) authorize(consumer string, trapped values.Received) (link, error) {
	linked, err := epoch.routes.find(route{consumer: consumer, alias: trapped.Alias})
	needed := values.Right{Subject: consumer, Target: linked.service, Action: trapped.Operation}

	if err != nil || !epoch.rights.holds(needed) {
		return linked, values.Denied
	}

	if len(trapped.Payload) > epoch.capacity.MaxPayloadBytes {
		return linked, values.Exhausted
	}

	return linked, nil
}

func (epoch *Epoch) access(request values.Request) []byte {
	outcome, err := epoch.platform.Access(request.Service, request.Operation, request.Payload)

	if err != nil {
		return values.Encoded(err)
	}

	return outcome
}

func (epoch *Epoch) isCongested(caller process, provider string) bool {
	return epoch.calls.count() >= epoch.capacity.OutstandingCalls ||
		len(epoch.calls.madeTo(provider)) >= epoch.capacity.Queue ||
		len(epoch.calls.madeBy(caller.id)) >= caller.limits.OutstandingCalls
}

func (epoch *Epoch) accept(made call) (string, error) {
	tick, err := epoch.platform.Now()

	if err != nil {
		return "", err
	}

	made.tick = tick

	if !answeredByLoader(made.provider) {
		handler, err := epoch.forkHandler(made.provider, made.request)

		if err != nil {
			return "", err
		}

		made.handler = handler
		made.request.Payload = nil
	}

	made.id = epoch.identities.next("call")
	epoch.calls.add(made)

	return made.id, nil
}

func (epoch *Epoch) forkHandler(process string, request values.Request) (string, error) {
	namespace, _, _ := strings.Cut(request.Service, "#")

	return epoch.fork(process, namespace+"#"+request.Operation, request.Payload)
}
