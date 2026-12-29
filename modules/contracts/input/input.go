package input

import (
	"github.com/BurntSushi/toml"
	"github.com/go-playground/validator/v10"

	"topsinoty.com/modules/contracts/values"
)

var Validate = validator.New()

func TOML[T any](source []byte, reason values.Reason) (T, values.Failure) {
	var found, none T

	meta, err := toml.Decode(string(source), &found)

	if err != nil || len(meta.Undecoded()) > 0 || Validate.Struct(found) != nil {
		return none, values.Rejected(reason)
	}

	return found, values.Failure{}
}
