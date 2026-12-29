package kernel

import (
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
	Delivered    bool
	Tick         uint64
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

	return epoch.deliver(Call{Consumer: controllerConsumer, Provider: provider}, request, platform)
}

func (epoch *Epoch) deliver(record Call, request values.Request, platform Platform) (string, error) {
	tick, err := platform.Now()

	if err != nil {
		return "", err
	}

	record.Tick = tick

	if record.Provider != values.Programs {
		record.Handler, err = epoch.ForkThread(
			Loader,
			record.Provider,
			entry(request),
			request.Payload,
			platform,
		)

		if err != nil {
			return "", err
		}
	}

	call := epoch.fresh("call")

	if record.Provider == values.Programs {
		epoch.unbound[call] = request
		epoch.asked = append(epoch.asked, values.Asked{
			Call:    call,
			Caller:  record.Consumer,
			Request: request,
		})
	} else {
		epoch.Threads[record.Handler].Call = call
	}

	epoch.Calls[call] = &record

	epoch.settle()

	return call, nil
}

func entry(request values.Request) string {
	prefix, _, _ := strings.Cut(request.Service, "#")

	return prefix + "#" + request.Operation
}

func (epoch *Epoch) reply(call string, record *Call, payload []byte, platform Platform) error {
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

	epoch.settle()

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

	if !known {
		return values.Timeout
	}

	if record.Delivered {
		delete(epoch.Calls, call)

		return values.Unknown
	}

	epoch.withdraw(call, record)
	epoch.settle()

	return values.Cancelled
}

func (epoch *Epoch) withdraw(id string, call *Call) {
	delete(epoch.Calls, id)
	delete(epoch.unbound, id)

	if handler, found := epoch.Threads[call.Handler]; found {
		handler.State = values.Terminated
	}
}

func (epoch *Epoch) withdrawCallsOf(consumer string, platform Platform) error {
	for _, id := range slices.Sorted(maps.Keys(epoch.Calls)) {
		call, live := epoch.Calls[id]

		if !live || call.Consumer != consumer {
			continue
		}

		program, started := epoch.forwarded[id]

		if call.Delivered && !started {
			continue
		}

		epoch.withdraw(id, call)
		delete(epoch.forwarded, id)

		if err := epoch.finish(program, platform); err != nil {
			return err
		}
	}

	return nil
}

func (epoch *Epoch) failCallsTo(provider string, platform Platform) error {
	for _, id := range slices.Sorted(maps.Keys(epoch.Calls)) {
		call, known := epoch.Calls[id]

		if !known || call.Provider != provider {
			continue
		}

		delete(epoch.Calls, id)

		var reason error = values.Closed

		if call.Delivered {
			reason = values.Unknown
		}

		if err := epoch.reply(id, call, values.Encoded(reason), platform); err != nil {
			return err
		}
	}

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
