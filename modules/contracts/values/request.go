package values

import "math"

const Memory = "memory"

const lastTick uint64 = 1 << 53

const (
	AbsentProvider   = "absent"
	KernelProvider   = "kernel"
	LoaderProvider   = "loader"
	PlatformProvider = "platform"
	Programs         = "programs"
)

func Served(provider string) bool {
	switch provider {
	case AbsentProvider, KernelProvider, LoaderProvider, PlatformProvider, Programs:
		return true
	}

	return false
}

type Capacity struct {
	Limits           Limits
	MemoryBytes      uint64
	Threads          int
	OutstandingCalls int
	Leases           int
	ControlThreads   int
	Queue            int
	MaxPayloadBytes  int
	Budget           uint64
}

type Staged struct {
	Module  string
	Profile string
	Image   []byte
	Limits  Limits
	Needs   []Need
	Roles   []string
}

type Asked struct {
	Call string
	Request
}

type Request struct {
	Service   string
	Operation string
	Payload   []byte
}

func Saturating(first, second uint64) uint64 {
	if first > math.MaxUint64-second {
		return math.MaxUint64
	}

	return first + second
}

func Deadline(tick, interval uint64) (uint64, Failure) {
	if interval == 0 || interval > lastTick || tick > lastTick-interval {
		return 0, Rejected(Invalid)
	}

	return tick + interval, Failure{}
}
