package loader

import "github.com/topsinoty/topsi-lib/go/values"

const (
	AbsentProvider   = "absent"
	KernelProvider   = "kernel"
	LoaderProvider   = "loader"
	PlatformProvider = "platform"
	ProgramsProvider = "programs"
)

type Image struct {
	Profile  string
	Contents []byte
	Bundles  [][]byte
}

type Staged struct {
	Module string
	Image  Image
	Limits Limits
	Needs  []Need
	Roles  []string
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
