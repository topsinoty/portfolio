package core

import "slices"

type Request struct {
	Service   string
	Operation string
	Payload   []byte
}

type Asked struct {
	Call   string
	Caller string
	Request
}

func answeredByLoader(provider string) bool {
	return provider == LoaderProvider || provider == Programs
}

type call struct {
	id           string
	consumer     string
	roles        []string
	alias        string
	callerThread string
	provider     string
	handler      string
	request      Request
	tick         uint64
	received     bool
	delivered    bool
	forwarded    bool
	abandoned    bool
}

func (call *call) waitsForLoader() bool {
	return !call.received && answeredByLoader(call.provider)
}

type calls struct {
	inAdmissionOrder []*call
	outcomes         map[string][]byte
}

func newCalls() calls {
	return calls{outcomes: map[string][]byte{}}
}

func (calls *calls) add(admitted call) {
	calls.inAdmissionOrder = append(calls.inAdmissionOrder, &admitted)
}

func (calls *calls) count() int {
	return len(calls.inAdmissionOrder)
}

func (calls *calls) first(matching func(*call) bool) (*call, bool) {
	for _, call := range calls.inAdmissionOrder {
		if matching(call) {
			return call, true
		}
	}

	return &call{}, false
}

func (calls *calls) all(matching func(*call) bool) []call {
	var found []call

	for _, call := range calls.inAdmissionOrder {
		if matching(call) {
			found = append(found, *call)
		}
	}

	return found
}

func (calls *calls) byID(id string) (*call, bool) {
	return calls.first(func(call *call) bool { return call.id == id })
}

func (calls *calls) find(id string) (call, bool) {
	found, open := calls.byID(id)

	return *found, open
}

func (calls *calls) handledBy(thread string) (call, bool) {
	found, open := calls.first(func(call *call) bool { return call.handler == thread })

	return *found, open
}

func (calls *calls) madeBy(consumer string) []call {
	return calls.all(func(call *call) bool { return call.consumer == consumer })
}

func (calls *calls) madeTo(provider string) []call {
	return calls.all(func(call *call) bool { return call.provider == provider })
}

func (calls *calls) isNext(waiting call) bool {
	first, _ := calls.first(func(call *call) bool { return call.provider == waiting.provider })

	return first.id == waiting.id
}

func (calls *calls) owesAnswer(provider string) bool {
	_, owed := calls.first(func(call *call) bool {
		return call.provider == provider && !call.abandoned
	})

	return owed
}

func (calls *calls) waitForLoader() bool {
	_, waiting := calls.first((*call).waitsForLoader)

	return waiting
}

func (calls *calls) receiveForLoader() (call, bool) {
	next, waiting := calls.first((*call).waitsForLoader)
	received := *next
	next.received = true

	if next.provider == LoaderProvider {
		next.delivered = true
		next.request.Payload = nil
	}

	return received, waiting
}

func (calls *calls) markDelivered(id string) {
	if delivered, open := calls.byID(id); open {
		delivered.delivered = true
	}
}

func (calls *calls) markAbandoned(id string) {
	if abandoned, open := calls.byID(id); open {
		abandoned.abandoned = true
	}
}

func (calls *calls) forward(id, process, handler string) {
	forwarded, _ := calls.remove(id)
	forwarded.provider = process
	forwarded.handler = handler
	forwarded.request.Payload = nil
	forwarded.forwarded = true

	calls.add(forwarded)
}

func (calls *calls) remove(id string) (call, bool) {
	removed, open := calls.find(id)

	calls.inAdmissionOrder = slices.DeleteFunc(calls.inAdmissionOrder, func(other *call) bool {
		return other.id == id
	})

	return removed, open
}

func (calls *calls) keepOutcome(id string, outcome []byte) {
	calls.outcomes[id] = outcome
}

func (calls *calls) takeOutcome(id string) ([]byte, bool) {
	outcome, finished := calls.outcomes[id]
	delete(calls.outcomes, id)

	return outcome, finished
}
