package values

type Staged struct {
	Module  string
	Profile string
	Image   []byte
	Limits  Limits
	Needs   []Need
	Roles   []string
}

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

type Received struct {
	Alias     string `validate:"required"`
	Operation string `validate:"required"`
	Payload   []byte
}

type Dispatched struct {
	Cause Cause
	Code  *int32
}

type Cause uint8

const (
	Yield Cause = iota
	Trap
	Expired
	Exit
	Fault
)

type Ended struct {
	End  End
	Code *int32
}

type End uint8

const (
	Exited End = iota
	Killed
	Faulted
)

var ends = [...]string{"EXITED", "KILLED", "FAULTED"}

func (end End) String() string { return ends[end] }
