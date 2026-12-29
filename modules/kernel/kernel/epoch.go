package kernel

import (
	"maps"
	"slices"
	"strconv"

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

	Calls   map[string]*Call
	results map[string][]byte

	asked     []values.Asked
	awaiting  map[string]bool
	unbound   map[string]values.Request
	forwarded map[string]string
}

func opened(id, policy string, capacity values.Capacity) Epoch {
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
		awaiting:  map[string]bool{},
		unbound:   map[string]values.Request{},
		forwarded: map[string]string{},
	}
}

func (epoch *Epoch) fresh(kind string) string {
	epoch.next++

	return epoch.ID + ":" + kind + ":" + strconv.FormatUint(epoch.next, 10)
}

func (epoch *Epoch) reclaim(platform Platform) error {
	for _, id := range slices.Sorted(maps.Keys(epoch.Processes)) {
		process := epoch.Processes[id]

		if process.End != nil {
			continue
		}

		if err := platform.Discard(process.Domain); err != nil {
			return err
		}
	}

	return nil
}
