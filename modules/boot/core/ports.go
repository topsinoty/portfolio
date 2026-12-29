package core

import (
	"topsinoty.com/modules/boot/loader"
)

type Capacity struct {
	Limits           loader.Limits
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
	Limits          loader.Limits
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
	After(name string) []byte
	Resumed(output []byte) (name, reason string)
}

type System interface {
	loader.Kernel
	loader.Authority
	Initialize(epoch, policy string, capacity Capacity) error
	Halt(epoch string) error
	Run(budget uint64) (bool, error)
	Abandon(call string) error
	Probe() (Probed, error)
	Now() (uint64, error)
}
