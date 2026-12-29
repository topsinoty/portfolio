package kernel

import "topsinoty.com/modules/contracts/values"

func (service *Service) ForkThread(process, entry string) (string, values.Failure) {
	return within(service, func(epoch *Epoch) (string, values.Failure) {
		return epoch.ForkThread(Loader, process, entry, []byte("{}"), service.Platform)
	})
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

func (service *Service) Inspect(target string) (values.State, values.Failure) {
	return within(service, func(epoch *Epoch) (values.State, values.Failure) {
		return epoch.Inspect(target)
	})
}

func (service *Service) Wait(process string) (values.Ended, values.Failure) {
	return within(service, func(epoch *Epoch) (values.Ended, values.Failure) {
		found, failure := epoch.Wait(Loader, process)

		if failure.Failed {
			return values.Ended{}, failure
		}

		if found == nil {
			return values.Ended{}, values.Rejected(values.Busy)
		}

		return *found, failure
	})
}

func (service *Service) Invoke(
	provider string,
	request values.Request,
) (string, values.Failure) {
	return within(service, func(epoch *Epoch) (string, values.Failure) {
		return epoch.Invoke(Controller, provider, request, service.Platform)
	})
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

func (service *Service) Run(budget uint64) (bool, values.Failure) {
	return within(service, func(epoch *Epoch) (bool, values.Failure) {
		return epoch.run(budget, service.Platform)
	})
}
