package kernel

import (
	"strings"

	"topsinoty.com/modules/contracts/values"
)

const controllerConsumer = "controller"

func entry(request values.Request) string {
	prefix, _, _ := strings.Cut(request.Service, "#")

	return prefix + "#" + request.Operation
}

func (epoch *Epoch) deliver(
	consumer, callerThread, provider string,
	request values.Request,
	platform Platform,
) (string, error) {
	handler := ""

	if provider != values.Programs {
		forked, err := epoch.ForkThread(Loader, provider, entry(request), request.Payload, platform)

		if err != nil {
			return "", err
		}

		handler = forked
	}

	call := epoch.fresh("call")

	if found, known := epoch.Threads[handler]; known {
		found.Call = call
	} else {
		epoch.unbound[call] = request
		epoch.asked = append(epoch.asked, values.Asked{Call: call, Request: request})
	}

	tick, err := platform.Now()

	if err != nil {
		return "", err
	}

	epoch.Calls[call] = &Call{
		Consumer:     consumer,
		CallerThread: callerThread,
		Provider:     provider,
		Handler:      handler,
		Tick:         tick,
	}

	epoch.settle()

	return call, nil
}

func (epoch *Epoch) Invoke(
	caller Caller,
	provider string,
	request values.Request,
	platform Platform,
) (string, error) {
	if caller != Controller {
		return "", values.Denied
	}

	if len(request.Payload) > epoch.Capacity.MaxPayloadBytes {
		return "", values.Exhausted
	}

	return epoch.deliver(controllerConsumer, "", provider, request, platform)
}

func (epoch *Epoch) Abandon(call string) error {
	delete(epoch.results, call)
	delete(epoch.unbound, call)

	record, known := epoch.Calls[call]

	if !known {
		return values.Timeout
	}

	delete(epoch.Calls, call)

	if record.Delivered {
		return values.Unknown
	}

	if handler, found := epoch.Threads[record.Handler]; found {
		handler.State = values.Terminated
	}

	epoch.settle()

	return values.Cancelled
}

func (epoch *Epoch) Take(call string) ([]byte, bool) {
	result, found := epoch.results[call]
	delete(epoch.results, call)

	return result, found
}

func (epoch *Epoch) reply(call string, record *Call, payload []byte, platform Platform) error {
	if record.Consumer == controllerConsumer {
		epoch.results[call] = payload

		return nil
	}

	return epoch.Answer(record.CallerThread, payload, platform)
}

func (epoch *Epoch) fail(
	call string,
	record *Call,
	err error,
	platform Platform,
) error {
	return epoch.reply(call, record, values.Encoded(err), platform)
}
