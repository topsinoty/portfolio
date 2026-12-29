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
	err = do(service, func(epoch *Epoch) error {
		spawned, refused := epoch.Spawn(Loader, module, service.Platform)

		if refused == nil {
			process = spawned
			thread = epoch.Processes[spawned].Threads[0]
		}

		return refused
	})

	return process, thread, err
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
