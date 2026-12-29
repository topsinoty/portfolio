package loader

import "topsinoty.com/modules/contracts/values"

const (
	AbsentProvider   = "absent"
	KernelProvider   = "kernel"
	LoaderProvider   = "loader"
	PlatformProvider = "platform"
	ProgramsProvider = "programs"
)

type Staged struct {
	Module  string
	Profile string
	Image   []byte
	Limits  values.Limits
	Needs   []values.Need
	Roles   []string
}

type Right struct {
	Subject string
	Target  string
	Action  string
}

type Request struct {
	Service   string
	Operation string
	Payload   []byte
}

type Asked struct {
	Call   string
	Caller string
	Request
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

type Kernel interface {
	Stage(staged Staged) error
	Spawn(module string) (process, thread string, err error)
	Grant(right Right) (string, error)
	Link(consumer, provider, alias string, contract values.Contract) error
	Retarget(from, to string) error
	Invoke(provider string, request Request) (string, error)
	Take(call string) ([]byte, bool, error)
	Receive() (Asked, bool, error)
	Answer(call string, outcome []byte) error
	Forward(call, process string) error
	Resume(target string) error
	Suspend(target string) error
	Inspect(target string) (State, error)
	Wait(process string) (Ended, error)
	Kill(process string) error
}
