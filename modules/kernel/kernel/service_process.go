package kernel

import "topsinoty.com/modules/contracts/values"

func (service *Service) ForkThread(process, entry string) (thread string, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) (refused values.Failure) {
		thread, refused = epoch.ForkThread(Loader, process, entry, []byte("{}"), service.Platform)

		return refused
	})

	return thread, failure
}

func (service *Service) Resume(target string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure { return epoch.Resume(Loader, target) })
}

func (service *Service) Suspend(target string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure { return epoch.Suspend(Loader, target) })
}

func (service *Service) Kill(process string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure {
		return epoch.Kill(Loader, process, service.Platform)
	})
}

func (service *Service) Inspect(target string) (state values.State, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) (refused values.Failure) {
		state, refused = epoch.Inspect(target)

		return refused
	})

	return state, failure
}

func (service *Service) Wait(process string) (ended values.Ended, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) values.Failure {
		found, refused := epoch.Wait(Loader, process)

		if refused.Failed {
			return refused
		}

		if found == nil {
			return values.Rejected(values.Busy)
		}

		ended = *found

		return refused
	})

	return ended, failure
}

func (service *Service) Invoke(
	provider string,
	request values.Request,
) (call string, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) (refused values.Failure) {
		call, refused = epoch.Invoke(Controller, provider, request, service.Platform)

		return refused
	})

	return call, failure
}

func (service *Service) Take(call string) (outcome []byte, taken bool, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) values.Failure {
		outcome, taken = epoch.Take(call)

		return values.Failure{}
	})

	return outcome, taken, failure
}

func (service *Service) Abandon(call string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure { return epoch.Abandon(call) })
}

func (service *Service) Receive() (asked values.Asked, found bool, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) values.Failure {
		asked, found = epoch.Receive()

		return values.Failure{}
	})

	return asked, found, failure
}

func (service *Service) Answer(call string, outcome []byte) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure {
		return epoch.Respond(call, outcome, service.Platform)
	})
}

func (service *Service) Forward(call, process string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure {
		return epoch.Forward(Loader, call, process, service.Platform)
	})
}

func (service *Service) Run(budget uint64) (ready bool, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) (refused values.Failure) {
		ready, refused = epoch.run(budget, service.Platform)

		return refused
	})

	return ready, failure
}
