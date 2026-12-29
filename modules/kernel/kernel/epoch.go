package kernel

import (
	"cmp"
	"errors"
	"maps"
	"slices"
	"strconv"
	"strings"

	"topsinoty.com/modules/contracts/values"
)

type Epoch struct {
	ID       string
	Policy   string
	Capacity values.Capacity
	next     uint64

	staged    map[string]values.Staged
	Processes map[string]*Process
	Threads   map[string]*Thread
	Ready     []string
	retiring  map[string]bool

	Grants map[string]values.Right
	Links  map[Route]*Link
	Leases map[string]Lease

	Calls     map[string]*Call
	forLoader []string
	results   map[string][]byte
}

func newEpoch(id, policy string, capacity values.Capacity) Epoch {
	return Epoch{
		ID:        id,
		Policy:    policy,
		Capacity:  capacity,
		staged:    map[string]values.Staged{},
		Processes: map[string]*Process{},
		Threads:   map[string]*Thread{},
		retiring:  map[string]bool{},
		Grants:    map[string]values.Right{},
		Links:     map[Route]*Link{},
		Leases:    map[string]Lease{},
		Calls:     map[string]*Call{},
		results:   map[string][]byte{},
	}
}

func (epoch *Epoch) fresh(kind string) string {
	epoch.next++

	return epoch.ID + ":" + kind + ":" + strconv.FormatUint(epoch.next, 10)
}

func inOrder(first, second string) int {
	return cmp.Or(cmp.Compare(len(first), len(second)), strings.Compare(first, second))
}

func (epoch *Epoch) discardDomains(platform Platform) error {
	var refused error

	for _, id := range slices.SortedFunc(maps.Keys(epoch.Processes), inOrder) {
		process := epoch.Processes[id]

		if process.End == nil {
			refused = errors.Join(refused, platform.Discard(process.Domain))
		}
	}

	return refused
}
