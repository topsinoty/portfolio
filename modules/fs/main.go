package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/os/share/contracts/provide/files"
	"topsinoty.com/os/share/contracts/types"
)

type (
	statResult = cm.Result[files.StatOutputShape, files.StatOutput, types.Error]
	listResult = cm.Result[types.Entries, types.Entries, types.Error]
)

//go:embed rules.toml
var rules []byte

var policy = libauthpol.Parse(rules)

func init() {
	files.Exports.Read = contracts.Serve1(func(path types.ID) wire.Blob {
		return wire.Answer[wire.Blob](read(path))
	})

	files.Exports.Write = contracts.Serve2(func(data cm.List[uint8], path types.ID) wire.Unit {
		return wire.Done(write(data, path))
	})

	files.Exports.Stat = contracts.Serve1(func(path types.ID) statResult {
		return wire.Answer[statResult](stat(path))
	})

	files.Exports.List = contracts.Serve1(func(path types.ID) listResult {
		return wire.Answer[listResult](list(path))
	})

	files.Exports.Chdir = contracts.Serve1(func(path types.ID) wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](chdir(path))
	})

	files.Exports.Checkpoint = contracts.Serve0(func() wire.Named[types.ID] {
		return wire.Answer[wire.Named[types.ID]](checkpoint())
	})

	files.Exports.Restore = contracts.Serve1(func(revision types.ID) wire.Unit {
		return wire.Done(restore(revision))
	})
}

func main() {}
