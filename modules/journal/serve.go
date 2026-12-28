//go:build tinygo.wasm

package main

import (
	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/journal/build/gen/os/journal/journal"
	"topsinoty.com/modules/journal/build/gen/os/process/process"
)

type outcome = cm.Result[journal.Error, struct{}, journal.Error]

var kept retained

func record(category journal.ID, detail string) outcome {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[outcome](*failure)
	}
	stamped := origin.OK()
	kept.add(entry{origin: string(stamped.Process), tick: uint64(stamped.Tick), category: string(category), detail: detail})
	return cm.OK[outcome](struct{}{})
}

func init() {
	journal.Exports.Record = contracts.Serve2(record)
}
