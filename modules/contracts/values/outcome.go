package values

import "encoding/json"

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

func Encoded(failure Failure) []byte {
	if failure.Interrupted {
		return Encode(outcome{Err: &refusal{Interrupted: &interruption{Outcome: failure.Ending.String()}}})
	}

	return Encode(outcome{Err: &refusal{Rejected: &rejection{Reason: failure.Reason.String()}}})
}

func (found refusal) failure() (Failure, bool) {
	if found.Rejected != nil {
		for reason, name := range reasons {
			if name == found.Rejected.Reason {
				return Rejected(reason), true
			}
		}
	}

	if found.Interrupted != nil {
		for ending, name := range endings {
			if name == found.Interrupted.Outcome {
				return Interrupted(ending), true
			}
		}
	}

	return Failure{}, false
}

func Parse(payload []byte) (json.RawMessage, Failure, bool) {
	var found outcome

	if json.Unmarshal(payload, &found) != nil {
		return found.OK, Failure{}, false
	}

	if len(found.OK) > 0 {
		return found.OK, Failure{}, true
	}

	if found.Err == nil {
		return found.OK, Failure{}, false
	}

	failure, known := found.Err.failure()

	return found.OK, failure, known
}

func Decode(payload []byte) (json.RawMessage, Failure) {
	output, failure, isOutcome := Parse(payload)

	if !isOutcome {
		return output, Rejected(Invalid)
	}

	return output, failure
}
