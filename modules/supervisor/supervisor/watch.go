package supervisor

import (
	"maps"
	"slices"
	"strconv"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/types"
)

const lastTick uint64 = 1 << 53

type Watch struct {
	Target   string
	Interval uint64
	Deadline uint64
	Role     cm.Option[types.Contract]
}

type Watches struct {
	issued uint64
	live   map[string]Watch
}

func Deadline(tick, interval uint64) (uint64, *types.Error) {
	if interval == 0 || interval > lastTick || tick > lastTick-interval {
		return 0, wire.Rejected(types.ReasonInvalid)
	}

	return tick + interval, nil
}

func (watches *Watches) Add(found Watch) string {
	watches.issued++
	id := "watch-" + strconv.FormatUint(watches.issued, 10)
	watches.Keep(id, found)

	return id
}

func (watches *Watches) Keep(id string, found Watch) {
	if watches.live == nil {
		watches.live = map[string]Watch{}
	}

	watches.live[id] = found
}

func (watches *Watches) Drop(id string) {
	delete(watches.live, id)
}

func (watches *Watches) Owned(caller, id string) (Watch, *types.Error) {
	found, present := watches.live[id]

	if !present {
		return found, wire.Rejected(types.ReasonMissing)
	}

	if found.Target != caller {
		return found, wire.Rejected(types.ReasonDenied)
	}

	return found, nil
}

func (watches *Watches) Due(tick uint64) []Watch {
	var ended []Watch

	for _, id := range slices.Sorted(maps.Keys(watches.live)) {
		if found := watches.live[id]; found.Deadline <= tick {
			ended = append(ended, found)

			delete(watches.live, id)
		}
	}

	return ended
}
