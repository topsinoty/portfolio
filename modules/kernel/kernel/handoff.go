package kernel

import "topsinoty.com/modules/contracts/values"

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

func (epoch *Epoch) Answer(call string, outcome []byte, platform Platform) error {
	if epoch.awaiting[call] {
		delete(epoch.awaiting, call)

		return epoch.wake(call, outcome, platform)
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
