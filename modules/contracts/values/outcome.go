package values

import (
	"encoding/json"
	"errors"
)

func Encode(value any) []byte {
	text, _ := json.Marshal(value)

	return text
}

type rejection struct {
	Reason string `json:"reason"`
}

type interruption struct {
	Outcome string `json:"outcome"`
}

type refusal struct {
	Rejected    *rejection    `json:"rejected,omitempty"`
	Interrupted *interruption `json:"interrupted,omitempty"`
}

type outcome struct {
	OK  json.RawMessage `json:"ok,omitempty"`
	Err *refusal        `json:"err,omitempty"`
}

func Encoded(err error) []byte {
	if ending, interrupted := errors.AsType[Ending](err); interrupted {
		return Encode(outcome{Err: &refusal{Interrupted: &interruption{Outcome: ending.Error()}}})
	}

	reason, _ := errors.AsType[Reason](err)

	return Encode(outcome{Err: &refusal{Rejected: &rejection{Reason: reason.Error()}}})
}

func (found refusal) cause() (error, bool) {
	if found.Rejected != nil {
		for reason, name := range reasons {
			if name == found.Rejected.Reason {
				return reason, true
			}
		}
	}

	if found.Interrupted != nil {
		for ending, name := range endings {
			if name == found.Interrupted.Outcome {
				return ending, true
			}
		}
	}

	return nil, false
}

func Parse(payload []byte) (output json.RawMessage, isOutcome bool, err error) {
	var found outcome

	if json.Unmarshal(payload, &found) != nil {
		return found.OK, false, nil
	}

	if len(found.OK) > 0 {
		return found.OK, true, nil
	}

	if found.Err == nil {
		return found.OK, false, nil
	}

	cause, known := found.Err.cause()

	return found.OK, known, cause
}

func Decode(payload []byte) (json.RawMessage, error) {
	output, isOutcome, err := Parse(payload)

	if !isOutcome {
		return output, Invalid
	}

	return output, err
}
