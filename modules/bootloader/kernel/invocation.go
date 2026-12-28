package kernel

type Pending struct {
	Call    string
	Payload []byte
}

func (epoch *Epoch) Unbound() []Pending {
	var pending []Pending
	for _, call := range ordered(epoch.unbound) {
		if _, known := epoch.Calls[call]; known {
			pending = append(pending, Pending{Call: call, Payload: epoch.unbound[call].payload})
		}
	}
	return pending
}

func (epoch *Epoch) Bind(caller Caller, call, process string, platform Platform) Failure {
	if !caller.trusted() {
		return Rejected(Denied)
	}
	waiting, known := epoch.unbound[call]
	if !known {
		return Rejected(Missing)
	}
	delete(epoch.unbound, call)
	thread, failure := epoch.ForkThread(Loader, process, waiting.entry, waiting.payload, platform)
	if failure.Failed {
		return failure
	}
	epoch.Threads[thread].Call = call
	if record, recorded := epoch.Calls[call]; recorded {
		record.Provider = process
		record.Handler = thread
	}
	epoch.settle()
	return Failure{}
}

func (epoch *Epoch) Refuse(call string, failure Failure, platform Platform) Failure {
	delete(epoch.unbound, call)
	record, known := epoch.Calls[call]
	if !known {
		return Failure{}
	}
	delete(epoch.Calls, call)
	return epoch.fail(call, record, failure, platform)
}
