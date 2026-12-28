package main

import "testing"

func Test_s10_a_full_log_drops_its_oldest_entry(t *testing.T) {
	var kept retained
	for tick := uint64(0); tick <= retention; tick++ {
		kept.add(entry{origin: "controller", tick: tick, category: "boot", detail: "started"})
	}
	first, last := kept.entries[0], kept.entries[len(kept.entries)-1]
	if len(kept.entries) != retention || first.tick != 1 || last.tick != retention || last.detail != "started" {
		t.Fatalf("kept %d entries, first %v, last %v", len(kept.entries), first, last)
	}
}
