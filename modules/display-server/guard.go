//go:build tinygo.wasm

package main

import (
	_ "embed"

	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func allowed(service, action string) error {
	return caller.Allowed(policy, service, action)
}
