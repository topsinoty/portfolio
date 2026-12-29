package journal_test

import (
	"testing"

	"topsinoty.com/modules/journal/journal"
)

func Test_s10_a_full_log_drops_its_oldest_entry(t *testing.T) {
	var kept journal.Log

	for tick := uint64(0); tick <= journal.Retention; tick++ {
		kept.Add(journal.Entry{Origin: "controller", Tick: tick, Category: "boot", Detail: "started"})
	}

	first, last := kept.Entries[0], kept.Entries[len(kept.Entries)-1]

	if len(kept.Entries) != journal.Retention || first.Tick != 1 || last.Tick != journal.Retention ||
		last.Detail != "started" {
		t.Fatalf("kept %d entries, first %v, last %v", len(kept.Entries), first, last)
	}
}
