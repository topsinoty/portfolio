//go:build tinygo.wasm

package main

import (
	_ "embed"

	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/types"
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func allowed(service, action string) *types.Error {
	return caller.Allowed(policy, service, action)
}
