//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/journal/journal"
	"topsinoty.com/os/share/contracts/call/process"
	service "topsinoty.com/os/share/contracts/provide/journal"
)

type outcome = cm.Result[service.Error, struct{}, service.Error]

var kept journal.Log

func record(category service.ID, detail string) outcome {
	origin := process.Origin()

	if failure := origin.Err(); failure != nil {
		return cm.Err[outcome](*failure)
	}

	stamped := origin.OK()
	kept.Add(journal.Entry{
		Origin:   string(stamped.Process),
		Tick:     uint64(stamped.Tick),
		Category: string(category),
		Detail:   detail,
	})

	return cm.OK[outcome](struct{}{})
}

func init() {
	service.Exports.Record = contracts.Serve2(record)
}
