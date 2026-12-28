//go:build tinygo.wasm

package main

import (
	"maps"
	"slices"
	"strconv"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/supervisor/build/gen/os/types/types"
)

const (
	lastTick uint64 = 1 << 53
	restarts uint64 = 3
)

type watch struct {
	target   string
	interval uint64
	deadline uint64
	role     cm.Option[types.Contract]
}

var (
	issued    uint64
	live      = map[string]watch{}
	restarted = map[types.Contract]uint64{}
)

func rejected(reason types.Reason) *types.Error {
	found := types.ErrorRejected(types.Rejected{Reason: reason})
	return &found
}

func deadline(tick, interval uint64) (uint64, *types.Error) {
	if interval == 0 || interval > lastTick || tick > lastTick-interval {
		return 0, rejected(types.ReasonInvalid)
	}
	return tick + interval, nil
}

func add(found watch) string {
	issued++
	id := "watch-" + strconv.FormatUint(issued, 10)
	live[id] = found
	return id
}

func owned(caller, id string) (watch, *types.Error) {
	found, present := live[id]
	if !present {
		return found, rejected(types.ReasonMissing)
	}
	if found.target != caller {
		return found, rejected(types.ReasonDenied)
	}
	return found, nil
}

func due(tick uint64) []watch {
	var ended []watch
	for _, id := range slices.Sorted(maps.Keys(live)) {
		if found := live[id]; found.deadline <= tick {
			ended = append(ended, found)
			delete(live, id)
		}
	}
	return ended
}
