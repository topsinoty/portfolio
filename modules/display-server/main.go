package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/os/share/contracts/provide/display"
	"topsinoty.com/os/share/contracts/provide/session"
	"topsinoty.com/os/share/contracts/types"
)

type (
	recalled = cm.Result[display.OptionSurfaceShape, cm.Option[types.Surface], types.Error]
	restored = cm.Result[session.OptionSnapshotShape, cm.Option[types.Snapshot], types.Error]
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func init() {
	display.Exports.Draw = contracts.Serve1(func(shown types.Surface) wire.Unit {
		return wire.Done(draw(shown))
	})

	display.Exports.Recall = contracts.Serve0(func() recalled {
		return wire.Answer[recalled](recall())
	})

	session.Exports.Save = contracts.Serve1(func(snapshot types.Snapshot) wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](save(snapshot))
	})

	session.Exports.Restore = contracts.Serve0(func() restored {
		return wire.Answer[restored](restore())
	})
}

func main() {}
