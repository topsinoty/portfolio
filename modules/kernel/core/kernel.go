package core

import "topsinoty.com/modules/contracts/values"

type Kernel struct {
	platform Platform
	requests Requests
	live     *Epoch
}

func New(platform Platform, requests Requests) *Kernel {
	return &Kernel{platform: platform, requests: requests}
}

func (kernel *Kernel) LiveEpoch() (*Epoch, error) {
	if kernel.live == nil {
		return nil, values.Closed
	}

	return kernel.live, nil
}

func (kernel *Kernel) Initialize(epoch string, capacity values.Capacity) error {
	if kernel.live != nil {
		return values.Conflict
	}

	kernel.live = newEpoch(epoch, capacity, kernel.platform, kernel.requests)

	return nil
}

func (kernel *Kernel) Halt(epoch string) error {
	ending, err := kernel.LiveEpoch()

	if err != nil {
		return err
	}

	if ending.identities.epoch != epoch {
		return values.Closed
	}

	kernel.live = nil

	return ending.discardDomains()
}
