package kernel

import "topsinoty.com/modules/contracts/values"

type Service struct {
	Kernel   *Kernel
	Platform Platform
}

func (service *Service) Initialize(epoch, policy string, capacity values.Capacity) values.Failure {
	return service.Kernel.Initialize(Controller, epoch, policy, capacity)
}

func (service *Service) Halt(epoch string) values.Failure {
	return service.Kernel.Halt(Controller, epoch, service.Platform)
}

func do(service *Service, act func(*Epoch) values.Failure) values.Failure {
	epoch, failure := service.Kernel.Epoch()

	if failure.Failed {
		return failure
	}

	return act(epoch)
}

func (service *Service) Stage(staged values.Staged) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure { return epoch.Stage(Loader, staged) })
}

func (service *Service) Spawn(module string) (process, thread string, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) values.Failure {
		spawned, refused := epoch.Spawn(Loader, module, service.Platform)

		if !refused.Failed {
			process = spawned
			thread = epoch.Processes[spawned].Threads[0]
		}

		return refused
	})

	return process, thread, failure
}

func (service *Service) Grant(right values.Right) (grant string, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) (refused values.Failure) {
		grant, refused = epoch.Grant(Loader, right)

		return refused
	})

	return grant, failure
}

func (service *Service) Revoke(grant string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure {
		return epoch.Revoke(Loader, grant, service.Platform)
	})
}

func (service *Service) Reserve(
	process, resource string,
	amount uint64,
) (lease string, failure values.Failure) {
	failure = do(service, func(epoch *Epoch) (refused values.Failure) {
		lease, refused = epoch.Reserve(Loader, process, resource, amount)

		return refused
	})

	return lease, failure
}

func (service *Service) Release(lease string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure { return epoch.ReleaseLease(Loader, lease) })
}

func (service *Service) Link(consumer, provider, alias string, contract values.Contract) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure {
		return epoch.Link(Loader, consumer, provider, alias, contract)
	})
}

func (service *Service) Unlink(consumer, alias string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure {
		return epoch.Unlink(Loader, consumer, alias, service.Platform)
	})
}

func (service *Service) Retarget(from, to string) values.Failure {
	return do(service, func(epoch *Epoch) values.Failure { return epoch.Retarget(Loader, from, to) })
}
