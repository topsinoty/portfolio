package kernel

import (
	"errors"
	"maps"
	"slices"
	"strings"

	"topsinoty.com/modules/contracts/values"
)

const controllerConsumer = "controller"

type Call struct {
	Consumer     string
	Alias        string
	CallerThread string
	Provider     string
	Handler      string
	Request      values.Request
	Tick         uint64
	Delivered    bool
	Forwarded    bool
	Abandoned    bool
}

func (epoch *Epoch) callsInOrder() []string {
	return slices.SortedFunc(maps.Keys(epoch.Calls), inOrder)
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

	if provider == values.LoaderProvider {
		return "", values.Missing
	}

	if len(request.Payload) > epoch.Capacity.MaxPayloadBytes {
		return "", values.Exhausted
	}

	call := Call{Consumer: controllerConsumer, Provider: provider, Request: request}

	return epoch.queue(call, platform)
}

func (epoch *Epoch) queue(call Call, platform Platform) (string, error) {
	if call.Provider == values.LoaderProvider || call.Provider == values.Programs {
		return epoch.queueForLoader(call, platform)
	}

	return epoch.queueForProcess(call, platform)
}

func (epoch *Epoch) queueForProcess(call Call, platform Platform) (string, error) {
	tick, err := platform.Now()

	if err != nil {
		return "", err
	}

	handler, err := epoch.forkHandler(call.Provider, call.Request, platform)

	if err != nil {
		return "", err
	}

	id := epoch.fresh("call")
	call.Tick = tick
	call.Handler = handler
	call.Request.Payload = nil
	epoch.Calls[id] = &call
	epoch.Threads[handler].Call = id

	epoch.updateReadiness()

	return id, nil
}

func (epoch *Epoch) forkHandler(
	process string,
	request values.Request,
	platform Platform,
) (string, error) {
	namespace, _, _ := strings.Cut(request.Service, "#")
	entry := namespace + "#" + request.Operation

	return epoch.ForkThread(Loader, process, entry, request.Payload, platform)
}

func (epoch *Epoch) closeCall(id string) {
	call := epoch.Calls[id]
	delete(epoch.Calls, id)
	epoch.forgetThread(call.Handler)

	if call.Forwarded {
		epoch.retiring[call.Provider] = true
	}
}

func (epoch *Epoch) reply(call string, record *Call, payload []byte, platform Platform) error {
	if record.Abandoned {
		return nil
	}

	if record.Consumer == controllerConsumer {
		epoch.results[call] = payload

		return nil
	}

	return epoch.wake(record.CallerThread, payload, platform)
}

func (epoch *Epoch) wake(thread string, payload []byte, platform Platform) error {
	found, known := epoch.Threads[thread]

	if !known || found.State == values.Terminated {
		return nil
	}

	found.Waiting = false

	if err := platform.Transfer(epoch.Processes[found.Process].Domain, thread, "", payload); err != nil {
		return epoch.End(found.Process, values.Faulted, platform)
	}

	epoch.updateReadiness()

	return nil
}

func (epoch *Epoch) Take(call string) ([]byte, bool) {
	result, found := epoch.results[call]
	delete(epoch.results, call)

	return result, found
}

func (epoch *Epoch) Abandon(call string) error {
	delete(epoch.results, call)

	record, known := epoch.Calls[call]

	if !known || record.Abandoned {
		return values.Timeout
	}

	if record.Delivered && !record.Forwarded {
		record.Abandoned = true

		return values.Unknown
	}

	epoch.closeCall(call)
	epoch.updateReadiness()

	if record.Delivered {
		return values.Unknown
	}

	return values.Cancelled
}

func (epoch *Epoch) closeQueuedCalls(matching func(*Call) bool, platform Platform) error {
	var refused error

	for _, id := range epoch.callsInOrder() {
		call, known := epoch.Calls[id]

		if !known || call.Delivered || !matching(call) {
			continue
		}

		epoch.closeCall(id)

		refused = errors.Join(
			refused,
			epoch.wake(call.CallerThread, values.Encoded(values.Closed), platform),
		)
	}

	epoch.updateReadiness()

	return refused
}

func (epoch *Epoch) withdrawCallsOf(consumer string, platform Platform) error {
	var refused error

	for _, id := range epoch.callsInOrder() {
		call, known := epoch.Calls[id]

		if !known || call.Consumer != consumer || call.Delivered && !call.Forwarded {
			continue
		}

		epoch.closeCall(id)

		if call.Forwarded {
			refused = errors.Join(refused, epoch.killIfLive(call.Provider, platform))
		}
	}

	return refused
}

func (epoch *Epoch) failCallsTo(provider string, platform Platform) error {
	var refused error

	for _, id := range epoch.callsInOrder() {
		call, known := epoch.Calls[id]

		if !known || call.Provider != provider {
			continue
		}

		epoch.closeCall(id)

		var reason error = values.Closed

		if call.Delivered {
			reason = values.Unknown
		}

		refused = errors.Join(refused, epoch.reply(id, call, values.Encoded(reason), platform))
	}

	return refused
}

type Stamp struct {
	Process string
	Tick    uint64
	Roles   []string
}

func (epoch *Epoch) Origin(thread string) (Stamp, error) {
	handler, known := epoch.Threads[thread]

	if !known || handler.Call == "" {
		return Stamp{}, values.Missing
	}

	call := epoch.Calls[handler.Call]
	found := Stamp{Process: call.Consumer, Tick: call.Tick, Roles: []string{}}

	if caller, known := epoch.Processes[call.Consumer]; known {
		found.Roles = append(found.Roles, caller.Roles...)
	}

	return found, nil
}
