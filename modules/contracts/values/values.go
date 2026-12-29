package values

type Reason uint8

const (
	Invalid Reason = iota
	Denied
	Missing
	Conflict
	Unsupported
	Exhausted
	Busy
	Closed
	Timeout
)

var reasons = map[Reason]string{
	Invalid:     "INVALID",
	Denied:      "DENIED",
	Missing:     "MISSING",
	Conflict:    "CONFLICT",
	Unsupported: "UNSUPPORTED",
	Exhausted:   "EXHAUSTED",
	Busy:        "BUSY",
	Closed:      "CLOSED",
	Timeout:     "TIMEOUT",
}

func (reason Reason) String() string { return reasons[reason] }

type Ending uint8

const (
	Failed Ending = iota
	Unknown
	Cancelled
)

var endings = map[Ending]string{
	Failed:    "FAILED",
	Unknown:   "UNKNOWN",
	Cancelled: "CANCELLED",
}

func (ending Ending) String() string { return endings[ending] }

type Cause uint8

const (
	Yield Cause = iota
	Trap
	Expired
	Exit
	Fault
)

type End uint8

const (
	Exited End = iota
	Killed
	Faulted
)

var ends = [...]string{"EXITED", "KILLED", "FAULTED"}

func (end End) String() string { return ends[end] }

type State uint8

const (
	Suspended State = iota
	Ready
	Running
	Waiting
	Active
	Terminated
)

var states = [...]string{"SUSPENDED", "READY", "RUNNING", "WAITING", "ACTIVE", "TERMINATED"}

func (state State) String() string { return states[state] }

type Failure struct {
	Failed      bool
	Interrupted bool
	Reason      Reason
	Ending      Ending
}

func (failure Failure) String() string {
	switch {
	case !failure.Failed:
		return "ok"
	case failure.Interrupted:
		return failure.Ending.String()
	}

	return failure.Reason.String()
}

func Rejected(reason Reason) Failure {
	return Failure{Failed: true, Reason: reason}
}

func Interrupted(ending Ending) Failure {
	return Failure{
		Failed:      true,
		Interrupted: true,
		Ending:      ending,
	}
}

type Limits struct {
	MemoryBytes      uint64 `json:"memoryBytes" toml:"memory-bytes" validate:"gt=0"`
	Threads          int    `json:"threads" toml:"threads" validate:"gt=0"`
	OutstandingCalls int    `json:"outstandingCalls" toml:"outstanding-calls" validate:"gt=0"`
}

type Bounds struct {
	InterruptTicks  uint64
	Limits          Limits
	MaxPayloadBytes int
	TicksPerSecond  uint64
	TransitionTicks uint64
}

type Contract struct {
	Service string `json:"service" toml:"service" validate:"required"`
	Version string `json:"version" toml:"version" validate:"required"`
	Pin     string `json:"pin" toml:"pin" validate:"required"`
}

type Right struct {
	Subject string `json:"subject" validate:"required"`
	Target  string `json:"target" validate:"required"`
	Action  string `json:"action" validate:"required"`
}

type Need struct {
	Target string `json:"target" toml:"target" validate:"required"`
	Action string `json:"action" toml:"action" validate:"required"`
}

type Ended struct {
	End  End
	Code *int32
}

type Dispatched struct {
	Cause Cause
	Code  *int32
}

type Received struct {
	Alias     string `validate:"required"`
	Operation string `validate:"required"`
	Payload   []byte
}

type Probed struct {
	Profiles   []string
	Facilities []string
	Bounds     Bounds
}
