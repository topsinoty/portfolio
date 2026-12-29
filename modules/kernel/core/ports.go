package core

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

type Platform interface {
	Now() (uint64, error)
	Prepare(profile string, image []byte) (domain string, err error)
	Enter(domain, thread, entry string, payload []byte) error
	Dispatch(domain, thread string, budget uint64) (Dispatched, error)
	Trapped(domain, thread string) (Received, error)
	Answer(domain, thread string, outcome []byte) error
	Result(domain, thread string) ([]byte, error)
	Access(facility, operation string, payload []byte) ([]byte, error)
	Discard(domain string) error
}

type Requests interface {
	Serve(requester Requester, request Request) (outcome []byte)
}
