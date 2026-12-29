package core

import (
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type Capacity struct {
	Limits           values.Limits
	MemoryBytes      uint64
	Threads          int
	OutstandingCalls int
	Leases           int
	ControlThreads   int
	Queue            int
	MaxPayloadBytes  int
	Budget           uint64
}

type Bounds struct {
	InterruptTicks  uint64
	Limits          values.Limits
	MaxPayloadBytes int
	TicksPerSecond  uint64
	TransitionTicks uint64
}

type Probed struct {
	Profiles   []string
	Facilities []string
	Bounds     Bounds
}

type Encoding interface {
	loader.Encoding
	Record(category, detail string) []byte
	IsRecord(payload []byte) bool
}

type System interface {
	loader.Kernel
	Initialize(epoch, policy string, capacity Capacity) error
	Halt(epoch string) error
	Run(budget uint64) (bool, error)
	Abandon(call string) error
	Probe() (Probed, error)
	Now() (uint64, error)
}
