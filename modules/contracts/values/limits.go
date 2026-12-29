package values

type Limits struct {
	MemoryBytes      uint64 `json:"memoryBytes" toml:"memory-bytes" validate:"gt=0"`
	Threads          int    `json:"threads" toml:"threads" validate:"gt=0"`
	OutstandingCalls int    `json:"outstandingCalls" toml:"outstanding-calls" validate:"gt=0"`
}

type Need struct {
	Target string `json:"target" toml:"target" validate:"required"`
	Action string `json:"action" toml:"action" validate:"required"`
}
