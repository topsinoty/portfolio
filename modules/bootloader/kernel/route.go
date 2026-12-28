package kernel

import "slices"

const (
	PlatformProvider = "platform"
	Programs         = "programs"
)

var local = []string{"kernel", "loader"}

func Served(provider string) bool {
	return slices.Contains(local, provider) || provider == PlatformProvider || provider == Programs
}

func Local(service string) string {
	switch service {
	case "os.kernel#Kernel", "os.process#Process":
		return "kernel"
	case "os.loader#Loader":
		return "loader"
	case "os.program#Program":
		return Programs
	}
	return ""
}

type Delivery struct {
	Caller    Caller
	Thread    string
	Service   string
	Operation string
	Payload   []byte
}

func (epoch *Epoch) admit(consumer, alias, operation string, payload []byte) (*Link, Failure) {
	link, known := epoch.Links[Route{Consumer: consumer, Alias: alias}]
	switch {
	case !known || !epoch.Holds(consumer, link.Contract.Service, operation):
		return link, Rejected(Denied)
	case len(payload) > epoch.Capacity.MaxPayloadBytes:
		return link, Rejected(Exhausted)
	}
	return link, Failure{}
}

func (epoch *Epoch) Route(consumer, thread, alias, operation string, payload []byte, platform Platform) (Turn, Failure) {
	link, failure := epoch.admit(consumer, alias, operation, payload)
	if failure.Failed {
		return Turn{}, epoch.Answer(thread, Encoded(failure), platform)
	}
	provider, service := link.Provider, link.Contract.Service
	if provider == PlatformProvider {
		result, failure := platform.Access(service, operation, payload)
		if failure.Failed {
			result = Encoded(failure)
		}
		return Turn{}, epoch.Answer(thread, result, platform)
	}
	if slices.Contains(local, provider) {
		epoch.waitOn(thread)
		delivery := Delivery{Caller: Caller{Process: consumer}, Thread: thread, Service: service, Operation: operation, Payload: payload}
		return Turn{Delivery: &delivery}, Failure{}
	}
	pending, outstanding, limit := 0, 0, 0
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
	if pending >= epoch.Capacity.Queue || outstanding >= limit {
		return Turn{}, epoch.Answer(thread, Encoded(Rejected(Busy)), platform)
	}
	request := Request{Service: service, Operation: operation, Payload: payload}
	if _, failure := epoch.deliver(consumer, thread, provider, request, platform); failure.Failed {
		return Turn{}, epoch.Answer(thread, Encoded(failure), platform)
	}
	epoch.waitOn(thread)
	return Turn{}, Failure{}
}

func (epoch *Epoch) waitOn(thread string) {
	if found, known := epoch.Threads[thread]; known {
		found.Waiting = true
	}
	epoch.settle()
}

func (epoch *Epoch) Answer(thread string, payload []byte, platform Platform) Failure {
	found, known := epoch.Threads[thread]
	if !known || found.State == Terminated {
		return Failure{}
	}
	found.Waiting = false
	if failure := platform.Transfer(epoch.domain(found.Process), thread, "", payload); failure.Failed {
		return failure
	}
	epoch.settle()
	return Failure{}
}

type Stamp struct {
	Process string
	Tick    uint64
	Roles   []string
}

func (epoch *Epoch) Origin(thread string) (Stamp, Failure) {
	for _, id := range ordered(epoch.Calls) {
		if call := epoch.Calls[id]; call.Handler == thread {
			found := Stamp{Process: call.Consumer, Tick: call.Tick, Roles: []string{}}
			if caller, known := epoch.Processes[call.Consumer]; known {
				found.Roles = append(found.Roles, caller.Roles...)
			}
			return found, Failure{}
		}
	}
	return Stamp{}, Rejected(Missing)
}

func (epoch *Epoch) failCallsTo(provider string, platform Platform) Failure {
	for _, id := range ordered(epoch.Calls) {
		call, known := epoch.Calls[id]
		if !known || call.Provider != provider {
			continue
		}
		delete(epoch.Calls, id)
		failure := Rejected(Closed)
		if call.Delivered {
			failure = Interrupted(Unknown)
		}
		if failed := epoch.fail(id, call, failure, platform); failed.Failed {
			return failed
		}
	}
	return Failure{}
}

func (epoch *Epoch) closeLink(route Route, platform Platform) Failure {
	link, known := epoch.Links[route]
	if !known {
		return Failure{}
	}
	delete(epoch.Links, route)
	for _, id := range ordered(epoch.Calls) {
		call, live := epoch.Calls[id]
		if !live || call.Consumer != route.Consumer || call.Provider != link.Provider || call.Delivered {
			continue
		}
		delete(epoch.Calls, id)
		if handler, found := epoch.Threads[call.Handler]; found {
			handler.State = Terminated
		}
		if failure := epoch.Answer(call.CallerThread, Encoded(Rejected(Closed)), platform); failure.Failed {
			return failure
		}
	}
	return Failure{}
}
