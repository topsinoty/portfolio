package kernel

import "topsinoty.com/modules/contracts/values"

type Service struct {
	Kernel   *Kernel
	Platform Platform
}

func (service *Service) Initialize(epoch, policy string, capacity values.Capacity) error {
	return service.Kernel.Initialize(Controller, epoch, policy, capacity)
}

func (service *Service) Halt(epoch string) error {
	return service.Kernel.Halt(Controller, epoch, service.Platform)
}

func (service *Service) Run(budget uint64) (bool, error) {
	return within(service, func(epoch *Epoch) (bool, error) {
		return epoch.run(budget, service.Platform)
	})
}

func within[T any](service *Service, act func(*Epoch) (T, error)) (T, error) {
	epoch, err := service.Kernel.Epoch()

	if err != nil {
		var none T

		return none, err
	}

	return act(epoch)
}

func do(service *Service, act func(*Epoch) error) error {
	_, err := within(service, func(epoch *Epoch) (struct{}, error) {
		return struct{}{}, act(epoch)
	})

	return err
}

func (service *Service) Stage(staged values.Staged) error {
	return do(service, func(epoch *Epoch) error { return epoch.Stage(Loader, staged) })
}

func (service *Service) Spawn(module string) (process, thread string, err error) {
	epoch, err := service.Kernel.Epoch()

	if err != nil {
		return "", "", err
	}

	process, err = epoch.Spawn(Loader, module, service.Platform)

	if err != nil {
		return "", "", err
	}

	return process, epoch.Processes[process].Threads[0], nil
}

func (service *Service) ForkThread(process, entry string) (string, error) {
	return within(service, func(epoch *Epoch) (string, error) {
		return epoch.ForkThread(Loader, process, entry, []byte("{}"), service.Platform)
	})
}

func (service *Service) Inspect(target string) (values.State, error) {
	return within(service, func(epoch *Epoch) (values.State, error) {
		return epoch.Inspect(target)
	})
}

func (service *Service) Suspend(target string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Suspend(Loader, target) })
}

func (service *Service) Resume(target string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Resume(Loader, target) })
}

func (service *Service) Wait(process string) (values.Ended, error) {
	return within(service, func(epoch *Epoch) (values.Ended, error) {
		return epoch.Wait(Loader, process)
	})
}

func (service *Service) Kill(process string) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Kill(Loader, process, service.Platform)
	})
}

func (service *Service) Grant(right values.Right) (string, error) {
	return within(service, func(epoch *Epoch) (string, error) {
		return epoch.Grant(Loader, right)
	})
}

func (service *Service) Revoke(grant string) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Revoke(Loader, grant, service.Platform)
	})
}

func (service *Service) Reserve(
	process, resource string,
	amount uint64,
) (string, error) {
	return within(service, func(epoch *Epoch) (string, error) {
		return epoch.Reserve(Loader, process, resource, amount)
	})
}

func (service *Service) Release(lease string) error {
	return do(service, func(epoch *Epoch) error { return epoch.ReleaseLease(Loader, lease) })
}

func (service *Service) Link(consumer, provider, alias string, contract values.Contract) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Link(Loader, consumer, provider, alias, contract)
	})
}

func (service *Service) Unlink(consumer, alias string) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Unlink(Loader, consumer, alias, service.Platform)
	})
}

func (service *Service) Retarget(from, to string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Retarget(Loader, from, to) })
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
	epoch, err := service.Kernel.Epoch()

	if err != nil {
		return nil, false, err
	}

	outcome, taken = epoch.Take(call)

	return outcome, taken, nil
}

func (service *Service) Abandon(call string) error {
	return do(service, func(epoch *Epoch) error { return epoch.Abandon(call) })
}

func (service *Service) Receive() (asked values.Asked, found bool, err error) {
	epoch, err := service.Kernel.Epoch()

	if err != nil {
		return values.Asked{}, false, err
	}

	asked, found = epoch.Receive()

	return asked, found, nil
}

func (service *Service) Answer(call string, outcome []byte) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Answer(call, outcome, service.Platform)
	})
}

func (service *Service) Forward(call, process string) error {
	return do(service, func(epoch *Epoch) error {
		return epoch.Forward(Loader, call, process, service.Platform)
	})
}
