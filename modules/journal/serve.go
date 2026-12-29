//go:build tinygo.wasm

package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/journal/journal"
	"topsinoty.com/os/share/contracts/call/process"
	service "topsinoty.com/os/share/contracts/provide/journal"
)

var kept journal.Log

func record(category service.ID, detail string) wire.Unit {
	origin, failure := wire.Take(process.Origin())

	if failure != nil {
		return wire.Done(failure)
	}

	kept.Add(journal.Entry{
		Origin:   string(origin.Process),
		Tick:     uint64(origin.Tick),
		Category: string(category),
		Detail:   detail,
	})

	return wire.Done(nil)
}

func init() {
	service.Exports.Record = contracts.Serve2(record)
}
