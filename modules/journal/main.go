package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/process"
	service "topsinoty.com/os/share/contracts/provide/journal"
)

const retention = 1024

type entry struct {
	origin   string
	tick     uint64
	category string
	detail   string
}

var entries []entry

func init() {
	service.Exports.Record = contracts.Serve2(record)
}

func record(category service.ID, detail string) wire.Unit {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return wire.Done(err)
	}

	if len(entries) >= retention {
		entries = entries[1:]
	}

	entries = append(entries, entry{
		origin:   string(origin.Process),
		tick:     uint64(origin.Tick),
		category: string(category),
		detail:   detail,
	})

	return wire.Done(nil)
}

func main() {}
