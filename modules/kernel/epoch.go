package kernel

import (
	"cmp"
	"maps"
	"slices"
	"strconv"
	"strings"
)

type Capacity struct {
	Limits           Limits
	MemoryBytes      uint64
	Threads          int
	OutstandingCalls int
	Leases           int
	ControlThreads   int
	Queue            int
	MaxPayloadBytes  int
	Budget           uint64
}

type Process struct {
	Module    string
	Domain    string
	Profile   string
	Limits    Limits
	Needs     map[Need]bool
	Suspended bool
	Threads   []string
	End       *Ended
	LastCode  *int32
	Serving   bool
	PerCall   map[string]bool
}

type Thread struct {
	Process   string
	State     State
	Suspended bool
	Waiting   bool
	Call      string
}

type Route struct {
	Consumer string
	Alias    string
}

type Link struct {
	Provider string
	Contract Contract
}

type Lease struct {
	Process  string
	Resource string
	Amount   uint64
}

type Call struct {
	Consumer     string
	CallerThread string
	Provider     string
	Handler      string
	Delivered    bool
	Tick         uint64
}

type parked struct {
	entry   string
	payload []byte
}

type Epoch struct {
	ID        string
	Policy    string
	Capacity  Capacity
	next      uint64
	Processes map[string]*Process
	Threads   map[string]*Thread
	Grants    map[string]Right
	Links     map[Route]*Link
	Leases    map[string]Lease
	Calls     map[string]*Call
	results   map[string][]byte
	unbound   map[string]parked
	Ready     []string
}

func opened(id, policy string, capacity Capacity) Epoch {
	return Epoch{
		ID:        id,
		Policy:    policy,
		Capacity:  capacity,
		Processes: map[string]*Process{},
		Threads:   map[string]*Thread{},
		Grants:    map[string]Right{},
		Links:     map[Route]*Link{},
		Leases:    map[string]Lease{},
		Calls:     map[string]*Call{},
		results:   map[string][]byte{},
		unbound:   map[string]parked{},
	}
}

func ordered[V any](found map[string]V) []string {
	return slices.Sorted(maps.Keys(found))
}

func (epoch *Epoch) routes() []Route {
	return slices.SortedFunc(maps.Keys(epoch.Links), func(first, second Route) int {
		return cmp.Or(strings.Compare(first.Consumer, second.Consumer), strings.Compare(first.Alias, second.Alias))
	})
}

func (epoch *Epoch) fresh(kind string) string {
	epoch.next++
	return epoch.ID + ":" + kind + ":" + strconv.FormatUint(epoch.next, 10)
}

func (epoch *Epoch) LiveThreads() int {
	live := 0
	for _, thread := range epoch.Threads {
		if thread.State != Terminated {
			live++
		}
	}
	return live
}

func (epoch *Epoch) Reserved(resource string) uint64 {
	var total uint64
	for _, lease := range epoch.Leases {
		if lease.Resource == resource {
			total += lease.Amount
		}
	}
	return total
}

func (epoch *Epoch) reclaim(platform Platform) Failure {
	for _, id := range ordered(epoch.Processes) {
		process := epoch.Processes[id]
		if process.End != nil {
			continue
		}
		if failure := platform.Discard(process.Domain); failure.Failed {
			return failure
		}
	}
	return Failure{}
}
