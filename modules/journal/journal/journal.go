package journal

const Retention = 1024

type Entry struct {
	Origin   string
	Tick     uint64
	Category string
	Detail   string
}

type Log struct {
	Entries []Entry
}

func (kept *Log) Add(found Entry) {
	if len(kept.Entries) >= Retention {
		kept.Entries = kept.Entries[1:]
	}

	kept.Entries = append(kept.Entries, found)
}
