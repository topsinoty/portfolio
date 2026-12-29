package loader

import (
	"encoding/json"
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type result struct {
	Process string  `json:"process"`
	Code    *int32  `json:"code,omitempty"`
	Reason  *string `json:"reason,omitempty"`
	Outcome *string `json:"outcome,omitempty"`
}

func (loader *Loader) Launch(caller, name string, payload []byte) (string, error) {
	program, err := loader.start(name, Program)

	if err != nil {
		return "", err
	}

	launched := &child{Instance: program, owner: caller, role: Program}

	if err := loader.send(launched, "Run", payload); err != nil {
		return "", errors.Join(loader.kernel.Kill(program.Process), err)
	}

	loader.adopt(launched)

	return program.Process, nil
}

func (loader *Loader) finish(launched *child) error {
	for _, launcher := range loader.children {
		if launcher.Process != launched.owner || launcher.role != Application {
			continue
		}

		if _, over := loader.ended(launcher.Process); !over {
			return loader.send(launcher, "Finish", values.Encode(launched.result()))
		}
	}

	return nil
}

func (launched *child) result() result {
	var decoded struct {
		Code *int32 `json:"code"`
	}

	found := result{Process: launched.Process}
	output, err := values.Decode(launched.outcome)

	switch cause := err.(type) {
	case values.Ending:
		found.Outcome = new(cause.Error())
	case values.Reason:
		found.Reason = new(cause.Error())
	default:
		_ = json.Unmarshal(output, &decoded)
		found.Code = decoded.Code
	}

	return found
}
