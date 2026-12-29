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
) (string, values.Failure) {
	handler := ""

	if provider != values.Programs {
		forked, failure := epoch.ForkThread(Loader, provider, entry(request), request.Payload, platform)

		if failure.Failed {
			return "", failure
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

	tick, failure := platform.Now()

	if failure.Failed {
		return "", failure
	}

	epoch.Calls[call] = &Call{
		Consumer:     consumer,
		CallerThread: callerThread,
		Provider:     provider,
		Handler:      handler,
		Tick:         tick,
	}

	epoch.settle()

	return call, values.Failure{}
}

func (epoch *Epoch) Invoke(
	caller Caller,
	provider string,
	request values.Request,
	platform Platform,
) (string, values.Failure) {
	if caller != Controller {
		return "", values.Rejected(values.Denied)
	}

	if len(request.Payload) > epoch.Capacity.MaxPayloadBytes {
		return "", values.Rejected(values.Exhausted)
	}

	return epoch.deliver(controllerConsumer, "", provider, request, platform)
}

func (epoch *Epoch) Abandon(call string) values.Failure {
	delete(epoch.results, call)
	delete(epoch.unbound, call)

	record, known := epoch.Calls[call]

	if !known {
		return values.Rejected(values.Timeout)
	}

	delete(epoch.Calls, call)

	if record.Delivered {
		return values.Interrupted(values.Unknown)
	}

	if handler, found := epoch.Threads[record.Handler]; found {
		handler.State = values.Terminated
	}

	epoch.settle()

	return values.Interrupted(values.Cancelled)
}

func (epoch *Epoch) Take(call string) ([]byte, bool) {
	result, found := epoch.results[call]
	delete(epoch.results, call)

	return result, found
}

func (epoch *Epoch) reply(call string, record *Call, payload []byte, platform Platform) values.Failure {
	if record.Consumer == controllerConsumer {
		epoch.results[call] = payload

		return values.Failure{}
	}

	return epoch.Answer(record.CallerThread, payload, platform)
}

func (epoch *Epoch) fail(
	call string,
	record *Call,
	failure values.Failure,
	platform Platform,
) values.Failure {
	return epoch.reply(call, record, values.Encoded(failure), platform)
}
