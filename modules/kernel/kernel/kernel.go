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
	Prepare(profile string, image []byte) (string, values.Failure)
	Dispatch(domain, thread string, budget uint64) (values.Dispatched, values.Failure)
	Receive(domain, thread string) (values.Received, values.Failure)
	Transfer(domain, thread, entry string, payload []byte) values.Failure
	Interrupt(domain string) values.Failure
	Discard(domain string) values.Failure
	Now() (uint64, values.Failure)
	Access(facility, operation string, payload []byte) ([]byte, values.Failure)
}

type Kernel struct {
	epoch Epoch
	live  bool
}

func (kernel *Kernel) Initialize(
	caller Caller,
	epoch, policy string,
	capacity values.Capacity,
) values.Failure {
	if caller != Controller {
		return values.Rejected(values.Denied)
	}

	if kernel.live {
		return values.Rejected(values.Conflict)
	}

	kernel.epoch = opened(epoch, policy, capacity)
	kernel.live = true

	return values.Failure{}
}

func (kernel *Kernel) Halt(caller Caller, epoch string, platform Platform) values.Failure {
	if caller != Controller {
		return values.Rejected(values.Denied)
	}

	if !kernel.live || kernel.epoch.ID != epoch {
		return values.Rejected(values.Closed)
	}

	ended := kernel.epoch
	kernel.epoch = Epoch{}
	kernel.live = false

	return ended.reclaim(platform)
}

func (kernel *Kernel) Epoch() (*Epoch, values.Failure) {
	if !kernel.live {
		return &kernel.epoch, values.Rejected(values.Closed)
	}

	return &kernel.epoch, values.Failure{}
}
