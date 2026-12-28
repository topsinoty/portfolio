package kernel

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
	Probe() (Probed, Failure)
	Prepare(profile string, image []byte) (string, Failure)
	Dispatch(domain, thread string, budget uint64) (Dispatched, Failure)
	Receive(domain, thread string) (Received, Failure)
	Transfer(domain, thread, entry string, payload []byte) Failure
	Interrupt(domain string) Failure
	Discard(domain string) Failure
	Now() (uint64, Failure)
	Access(facility, operation string, payload []byte) ([]byte, Failure)
}

type Kernel struct {
	epoch Epoch
	live  bool
}

func (kernel *Kernel) Initialize(caller Caller, epoch, policy string, capacity Capacity) Failure {
	if caller != Controller {
		return Rejected(Denied)
	}
	if kernel.live {
		return Rejected(Conflict)
	}
	kernel.epoch = opened(epoch, policy, capacity)
	kernel.live = true
	return Failure{}
}

func (kernel *Kernel) Halt(caller Caller, epoch string, platform Platform) Failure {
	if caller != Controller {
		return Rejected(Denied)
	}
	if !kernel.live || kernel.epoch.ID != epoch {
		return Rejected(Closed)
	}
	ended := kernel.epoch
	kernel.epoch = Epoch{}
	kernel.live = false
	return ended.reclaim(platform)
}

func (kernel *Kernel) Epoch() (*Epoch, Failure) {
	if !kernel.live {
		return &kernel.epoch, Rejected(Closed)
	}
	return &kernel.epoch, Failure{}
}
