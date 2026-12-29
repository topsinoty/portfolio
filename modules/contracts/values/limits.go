package values

const Memory = "memory"

type Limits struct {
	MemoryBytes      uint64 `json:"memoryBytes" toml:"memory-bytes" validate:"gt=0"`
	Threads          int    `json:"threads" toml:"threads" validate:"gt=0"`
	OutstandingCalls int    `json:"outstandingCalls" toml:"outstanding-calls" validate:"gt=0"`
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

type Bounds struct {
	InterruptTicks  uint64
	Limits          Limits
	MaxPayloadBytes int
	TicksPerSecond  uint64
	TransitionTicks uint64
}

type Probed struct {
	Profiles   []string
	Facilities []string
	Bounds     Bounds
}
