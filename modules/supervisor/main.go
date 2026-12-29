package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	service "topsinoty.com/os/share/contracts/provide/supervisor"
	"topsinoty.com/os/share/contracts/types"
)

func init() {
	service.Exports.Watch = contracts.Serve3(
		func(interval types.Amount, target types.ProcessID, role cm.Option[types.Contract]) wire.Named[types.ID] {
			return wire.Answer[wire.Named[types.ID]](watch(interval, target, role))
		},
	)

	service.Exports.Progress = contracts.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(progress(id))
	})

	service.Exports.Unwatch = contracts.Serve1(func(id types.ID) wire.Unit {
		return wire.Done(unwatch(id))
	})

	service.Exports.Investigate = contracts.Serve0(func() wire.Unit {
		return wire.Done(investigate())
	})
}

func main() {}
