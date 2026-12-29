package input

import (
	"bytes"
	"encoding/json"
	"io"

	"github.com/BurntSushi/toml"
	"github.com/go-playground/validator/v10"

	"topsinoty.com/modules/contracts/values"
)

var Validate = validator.New()

func TOML[T any](source []byte, reason values.Reason) (T, error) {
	var found, none T

	meta, err := toml.Decode(string(source), &found)

	if err != nil || len(meta.Undecoded()) > 0 || Validate.Struct(found) != nil {
		return none, reason
	}

	return found, nil
}

func JSON[T any](source []byte, rules string) (T, error) {
	var found, none T

	decoder := json.NewDecoder(bytes.NewReader(source))
	decoder.DisallowUnknownFields()

	if decoder.Decode(&found) != nil || decoder.Decode(new(json.RawMessage)) != io.EOF {
		return none, values.Invalid
	}

	if Validate.Var(found, rules) != nil {
		return none, values.Invalid
	}

	return found, nil
}
