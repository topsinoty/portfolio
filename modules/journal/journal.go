package main

const retention = 1024

type entry struct {
	origin   string
	tick     uint64
	category string
	detail   string
}

type retained struct {
	entries []entry
}

func (kept *retained) add(found entry) {
	if len(kept.entries) >= retention {
		kept.entries = kept.entries[1:]
	}
	kept.entries = append(kept.entries, found)
}

func main() {}
