package main

import (
	_ "embed"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/provide/display"
	"topsinoty.com/os/share/contracts/provide/session"
	"topsinoty.com/os/share/contracts/types"
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func init() {
	display.Exports.Present = contracts.Serve3(present)

	session.Exports.Save = contracts.Serve1(func(snapshot types.Snapshot) wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](save(snapshot))
	})

	session.Exports.Restore = contracts.Serve0(func() restored {
		return wire.Answer[restored](restore())
	})
}

func allowed(service, action string) error {
	return caller.Allowed(policy, service, action)
}

func main() {}
