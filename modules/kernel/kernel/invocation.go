package kernel

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) Receive() (values.Asked, bool) {
	for len(epoch.asked) > 0 {
		next := epoch.asked[0]

		epoch.asked = epoch.asked[1:]

		if _, parked := epoch.unbound[next.Call]; parked || epoch.awaiting[next.Call] {
			return next, true
		}
	}

	return values.Asked{}, false
}

func (epoch *Epoch) Respond(call string, outcome []byte, platform Platform) error {
	if epoch.awaiting[call] {
		delete(epoch.awaiting, call)

		return epoch.Answer(call, outcome, platform)
	}

	if _, parked := epoch.unbound[call]; !parked {
		return values.Missing
	}

	delete(epoch.unbound, call)

	record, known := epoch.Calls[call]

	if !known {
		return nil
	}

	delete(epoch.Calls, call)

	return epoch.reply(call, record, outcome, platform)
}

func (epoch *Epoch) Forward(caller Caller, call, process string, platform Platform) error {
	if !caller.trusted() {
		return values.Denied
	}

	waiting, parked := epoch.unbound[call]

	if !parked {
		return values.Missing
	}

	thread, err := epoch.ForkThread(Loader, process, entry(waiting), waiting.Payload, platform)

	if err != nil {
		return err
	}

	delete(epoch.unbound, call)
	epoch.Threads[thread].Call = call

	epoch.forwarded[call] = process

	if record, recorded := epoch.Calls[call]; recorded {
		record.Provider = process
		record.Handler = thread
	}

	epoch.settle()

	return nil
}

func (epoch *Epoch) reap(platform Platform) error {
	for _, call := range slices.Sorted(maps.Keys(epoch.forwarded)) {
		if _, live := epoch.Calls[call]; live {
			continue
		}

		process := epoch.forwarded[call]
		delete(epoch.forwarded, call)

		if err := epoch.finish(process, platform); err != nil {
			return err
		}
	}

	for _, process := range slices.Sorted(maps.Keys(epoch.retiring)) {
		if epoch.called(process) {
			continue
		}

		delete(epoch.retiring, process)

		if err := epoch.finish(process, platform); err != nil {
			return err
		}
	}

	return nil
}

func (epoch *Epoch) called(process string) bool {
	for _, call := range epoch.Calls {
		if call.Provider == process {
			return true
		}
	}

	return false
}

func (epoch *Epoch) finish(process string, platform Platform) error {
	if !epoch.live(process) {
		return nil
	}

	return epoch.End(process, values.Killed, platform)
}
