package kernel

import "topsinoty.com/modules/contracts/values"

func (service *Service) ForkThread(process, entry string) (string, error) {
	return within(service, func(epoch *Epoch) (string, error) {
		return epoch.ForkThread(Loader, process, entry, []byte("{}"), service.Platform)
	})
}

func (service *Service) Resume(target string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Resume(Loader, target) })
}

func (service *Service) Suspend(target string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Suspend(Loader, target) })
}

func (service *Service) Kill(process string) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Kill(Loader, process, service.Platform)
	})
}

func (service *Service) Inspect(target string) (values.State, error) {
	return within(service, func(epoch *Epoch) (values.State, error) {
		return epoch.Inspect(target)
	})
}

func (service *Service) Wait(process string) (values.Ended, error) {
	return within(service, func(epoch *Epoch) (values.Ended, error) {
		return epoch.Wait(Loader, process)
	})
}

func (service *Service) Invoke(
	provider string,
	request values.Request,
) (string, error) {
	return within(service, func(epoch *Epoch) (string, error) {
		return epoch.Invoke(Controller, provider, request, service.Platform)
	})
}

func (service *Service) Take(call string) (outcome []byte, taken bool, err error) {
	err = do(service, func(epoch *Epoch) error {
		outcome, taken = epoch.Take(call)

		return nil
	})

	return outcome, taken, err
}

func (service *Service) Abandon(call string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Abandon(call) })
}

func (service *Service) Receive() (asked values.Asked, found bool, err error) {
	err = do(service, func(epoch *Epoch) error {
		asked, found = epoch.Receive()

		return nil
	})

	return asked, found, err
}

func (service *Service) Answer(call string, outcome []byte) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Respond(call, outcome, service.Platform)
	})
}

func (service *Service) Forward(call, process string) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Forward(Loader, call, process, service.Platform)
	})
}

func (service *Service) Run(budget uint64) (bool, error) {
	return within(service, func(epoch *Epoch) (bool, error) {
		return epoch.run(budget, service.Platform)
	})
}
