package core

import "topsinoty.com/modules/contracts/values"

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

type End uint8

const (
	Exited End = iota
	Killed
	Faulted
)

var ends = [...]string{"EXITED", "KILLED", "FAULTED"}

func (end End) String() string { return ends[end] }

type Processes interface {
	Caller() (Caller, error)
	State(process string) (State, error)
	Suspend(process string) error
	Kill(process string) error
	ConfirmEnd(process string) (End, error)
}

type Roles interface {
	Server(role values.Contract) (process string, err error)
	Start(role values.Contract) (instance string, err error)
}

type Journal interface {
	Record(finding Finding) error
}

type Caller struct {
	Process string
	Tick    uint64
}

type Finding struct {
	Target        string
	State         State
	Uninspected   error
	StopRequested bool
	End           End
	Unconfirmed   error
	Restart       Restart
}

type Restart struct {
	Role         *values.Contract
	LimitReached bool
	Instance     string
	Failure      error
}
