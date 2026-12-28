package kernel

import "strings"

type Request struct {
	Service   string
	Operation string
	Payload   []byte
}

const controllerConsumer = "controller"

func (epoch *Epoch) deliver(consumer, callerThread, provider string, request Request, platform Platform) (string, Failure) {
	prefix, _, _ := strings.Cut(request.Service, "#")
	entry := prefix + "#" + request.Operation
	handler := ""
	if !epoch.Isolated(provider, request.Service) {
		forked, failure := epoch.ForkThread(Loader, provider, entry, request.Payload, platform)
		if failure.Failed {
			return "", failure
		}
		handler = forked
	}
	call := epoch.fresh("call")
	if found, known := epoch.Threads[handler]; known {
		found.Call = call
	} else {
		epoch.unbound[call] = parked{entry: entry, payload: request.Payload}
	}
	tick, failure := platform.Now()
	if failure.Failed {
		return "", failure
	}
	epoch.Calls[call] = &Call{Consumer: consumer, CallerThread: callerThread, Provider: provider, Handler: handler, Tick: tick}
	epoch.settle()
	return call, Failure{}
}

func (epoch *Epoch) Invoke(caller Caller, provider string, request Request, platform Platform) (string, Failure) {
	if caller != Controller {
		return "", Rejected(Denied)
	}
	if len(request.Payload) > epoch.Capacity.MaxPayloadBytes {
		return "", Rejected(Exhausted)
	}
	return epoch.deliver(controllerConsumer, "", provider, request, platform)
}

func (epoch *Epoch) Abandon(call string) Failure {
	delete(epoch.results, call)
	delete(epoch.unbound, call)
	record, known := epoch.Calls[call]
	if !known {
		return Rejected(Timeout)
	}
	delete(epoch.Calls, call)
	if record.Delivered {
		return Interrupted(Unknown)
	}
	if handler, found := epoch.Threads[record.Handler]; found {
		handler.State = Terminated
	}
	epoch.settle()
	return Interrupted(Cancelled)
}

func (epoch *Epoch) Take(call string) ([]byte, bool) {
	result, found := epoch.results[call]
	delete(epoch.results, call)
	return result, found
}

func (epoch *Epoch) reply(call string, record *Call, payload []byte, platform Platform) Failure {
	if record.Consumer == controllerConsumer {
		epoch.results[call] = payload
		return Failure{}
	}
	return epoch.Answer(record.CallerThread, payload, platform)
}

func (epoch *Epoch) fail(call string, record *Call, failure Failure, platform Platform) Failure {
	return epoch.reply(call, record, Encoded(failure), platform)
}
