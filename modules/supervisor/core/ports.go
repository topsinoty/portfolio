package core

import "topsinoty.com/modules/contracts/values"

type Processes interface {
	Caller() (Caller, error)
	State(process string) (values.State, error)
	Suspend(process string) error
	Kill(process string) error
	ConfirmEnd(process string) (values.End, error)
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
	State         values.State
	Uninspected   error
	StopRequested bool
	End           values.End
	Unconfirmed   error
	Restart       Restart
}

type Restart struct {
	Role         *values.Contract
	LimitReached bool
	Instance     string
	Failure      error
}
