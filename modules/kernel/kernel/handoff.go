package kernel

import "topsinoty.com/modules/contracts/values"

func (epoch *Epoch) queueForLoader(call Call, platform Platform) (string, error) {
	tick, err := platform.Now()

	if err != nil {
		return "", err
	}

	id := epoch.fresh("call")
	call.Tick = tick
	epoch.Calls[id] = &call
	epoch.forLoader = append(epoch.forLoader, id)

	return id, nil
}

func (epoch *Epoch) Receive() (values.Asked, bool) {
	for len(epoch.forLoader) > 0 {
		id := epoch.forLoader[0]
		epoch.forLoader = epoch.forLoader[1:]
		call, known := epoch.Calls[id]

		if !known {
			continue
		}

		asked := values.Asked{Call: id, Caller: call.Consumer, Request: call.Request}

		if call.Provider == values.LoaderProvider {
			call.Delivered = true
			call.Request.Payload = nil
		}

		return asked, true
	}

	return values.Asked{}, false
}

func (epoch *Epoch) Answer(call string, outcome []byte, platform Platform) error {
	record, known := epoch.Calls[call]

	if !known || record.Handler != "" {
		return values.Missing
	}

	epoch.closeCall(call)

	return epoch.reply(call, record, outcome, platform)
}

func (epoch *Epoch) Forward(caller Caller, call, process string, platform Platform) error {
	if !caller.trusted() {
		return values.Denied
	}

	record, known := epoch.Calls[call]

	if !known || record.Provider != values.Programs {
		return values.Missing
	}

	handler, err := epoch.forkHandler(process, record.Request, platform)

	if err != nil {
		return err
	}

	record.Provider = process
	record.Handler = handler
	record.Request.Payload = nil
	record.Forwarded = true
	epoch.Threads[handler].Call = call

	epoch.updateReadiness()

	return nil
}
