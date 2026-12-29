package core

import "topsinoty.com/modules/contracts/values"

type Platform interface {
	Now() (uint64, error)
	Prepare(profile string, image []byte) (domain string, err error)
	Enter(domain, thread, entry string, payload []byte) error
	Dispatch(domain, thread string, budget uint64) (values.Dispatched, error)
	Trapped(domain, thread string) (values.Received, error)
	Answer(domain, thread string, outcome []byte) error
	Result(domain, thread string) ([]byte, error)
	Access(facility, operation string, payload []byte) ([]byte, error)
	Discard(domain string) error
}

type Requests interface {
	Serve(requester Requester, request values.Request) (outcome []byte)
}
