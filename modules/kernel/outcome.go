package kernel

import "encoding/json"

func Encode(value any) []byte {
	text, _ := json.Marshal(value)
	return text
}

func Encoded(failure Failure) []byte {
	body := map[string]any{"rejected": map[string]string{"reason": failure.Reason.String()}}
	if failure.Interrupted {
		body = map[string]any{"interrupted": map[string]string{"outcome": failure.Ending.String()}}
	}
	return Encode(map[string]any{"err": body})
}

type encodedOutcome struct {
	OK  json.RawMessage `json:"ok"`
	Err struct {
		Rejected struct {
			Reason string `json:"reason"`
		} `json:"rejected"`
		Interrupted struct {
			Outcome string `json:"outcome"`
		} `json:"interrupted"`
	} `json:"err"`
}

func parse(payload []byte) (json.RawMessage, Failure, bool) {
	var found encodedOutcome
	if json.Unmarshal(payload, &found) != nil {
		return found.OK, Failure{}, false
	}
	if len(found.OK) > 0 {
		return found.OK, Failure{}, true
	}
	for reason, name := range reasons {
		if name == found.Err.Rejected.Reason {
			return found.OK, Rejected(reason), true
		}
	}
	for ending, name := range endings {
		if name == found.Err.Interrupted.Outcome {
			return found.OK, Interrupted(ending), true
		}
	}
	return found.OK, Failure{}, false
}

func Decode(payload []byte) (json.RawMessage, Failure) {
	output, failure, isOutcome := parse(payload)
	if !isOutcome {
		return output, Rejected(Invalid)
	}
	return output, failure
}
