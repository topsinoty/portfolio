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

func (epoch *Epoch) Respond(call string, outcome []byte, platform Platform) values.Failure {
	if epoch.awaiting[call] {
		delete(epoch.awaiting, call)

		return epoch.Answer(call, outcome, platform)
	}

	if _, parked := epoch.unbound[call]; !parked {
		return values.Rejected(values.Missing)
	}

	delete(epoch.unbound, call)

	record, known := epoch.Calls[call]

	if !known {
		return values.Failure{}
	}

	delete(epoch.Calls, call)

	return epoch.reply(call, record, outcome, platform)
}

func (epoch *Epoch) Forward(caller Caller, call, process string, platform Platform) values.Failure {
	if !caller.trusted() {
		return values.Rejected(values.Denied)
	}

	waiting, parked := epoch.unbound[call]

	if !parked {
		return values.Rejected(values.Missing)
	}

	thread, failure := epoch.ForkThread(Loader, process, entry(waiting), waiting.Payload, platform)

	if failure.Failed {
		return failure
	}

	delete(epoch.unbound, call)
	epoch.Threads[thread].Call = call

	epoch.forwarded[call] = process

	if record, recorded := epoch.Calls[call]; recorded {
		record.Provider = process
		record.Handler = thread
	}

	epoch.settle()

	return values.Failure{}
}

func (epoch *Epoch) reap(platform Platform) values.Failure {
	for _, call := range slices.Sorted(maps.Keys(epoch.forwarded)) {
		if _, live := epoch.Calls[call]; live {
			continue
		}

		process := epoch.forwarded[call]
		delete(epoch.forwarded, call)

		if failure := epoch.finish(process, platform); failure.Failed {
			return failure
		}
	}

	for _, process := range slices.Sorted(maps.Keys(epoch.retiring)) {
		if epoch.called(process) {
			continue
		}

		delete(epoch.retiring, process)

		if failure := epoch.finish(process, platform); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}

func (epoch *Epoch) called(process string) bool {
	for _, call := range epoch.Calls {
		if call.Provider == process {
			return true
		}
	}

	return false
}

func (epoch *Epoch) finish(process string, platform Platform) values.Failure {
	if !epoch.live(process) {
		return values.Failure{}
	}

	return epoch.End(process, values.Killed, platform)
}
