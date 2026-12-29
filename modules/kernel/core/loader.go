package core

import "topsinoty.com/modules/contracts/values"

func (epoch *Epoch) Receive() (values.Asked, bool) {
	received, waiting := epoch.calls.receiveForLoader()

	return values.Asked{
		Call:    received.id,
		Caller:  received.consumer,
		Request: received.request,
	}, waiting
}

func (epoch *Epoch) Answer(id string, outcome []byte) error {
	waiting, open := epoch.calls.find(id)

	if !open || waiting.handler != "" {
		return values.Missing
	}

	epoch.closeCall(id)

	return epoch.reply(waiting, outcome)
}

func (epoch *Epoch) Forward(id, process string) error {
	waiting, open := epoch.calls.find(id)

	if !open || waiting.provider != values.Programs {
		return values.Missing
	}

	handler, err := epoch.forkHandler(process, waiting.request)

	if err != nil {
		return err
	}

	epoch.calls.forward(id, process, handler)

	return nil
}
