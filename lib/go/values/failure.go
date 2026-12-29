package values

import "errors"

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

func (reason Reason) Error() string { return reasons[reason] }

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

func (ending Ending) Error() string { return endings[ending] }

func Refusal(err error) (reason Reason, refused bool) {
	if _, interrupted := errors.AsType[Ending](err); interrupted {
		return reason, false
	}

	return errors.AsType[Reason](err)
}

func Interruption(err error) Ending {
	ending, _ := errors.AsType[Ending](err)

	return ending
}
