package kernel

import "topsinoty.com/modules/contracts/values"

type trust uint8

const (
	untrusted trust = iota
	controlling
	loading
)

type Caller struct {
	Process string
	trust   trust
}

var (
	Controller = Caller{trust: controlling}
	Loader     = Caller{trust: loading}
)

func (caller Caller) trusted() bool {
	return caller.trust != untrusted
}

func (caller Caller) is(process string) bool {
	return caller.trust == untrusted && caller.Process == process
}

type Platform interface {
	Prepare(profile string, image []byte) (string, error)
	Dispatch(domain, thread string, budget uint64) (values.Dispatched, error)
	Receive(domain, thread string) (values.Received, error)
	Transfer(domain, thread, entry string, payload []byte) error
	Interrupt(domain string) error
	Discard(domain string) error
	Now() (uint64, error)
	Access(facility, operation string, payload []byte) ([]byte, error)
}

type Kernel struct {
	epoch Epoch
	live  bool
}

func (kernel *Kernel) Initialize(
	caller Caller,
	epoch, policy string,
	capacity values.Capacity,
) error {
	if caller != Controller {
		return values.Denied
	}

	if kernel.live {
		return values.Conflict
	}

	kernel.epoch = opened(epoch, policy, capacity)
	kernel.live = true

	return nil
}

func (kernel *Kernel) Halt(caller Caller, epoch string, platform Platform) error {
	if caller != Controller {
		return values.Denied
	}

	if !kernel.live || kernel.epoch.ID != epoch {
		return values.Closed
	}

	ended := kernel.epoch
	kernel.epoch = Epoch{}
	kernel.live = false

	return ended.reclaim(platform)
}

func (kernel *Kernel) Epoch() (*Epoch, error) {
	if !kernel.live {
		return &kernel.epoch, values.Closed
	}

	return &kernel.epoch, nil
}
