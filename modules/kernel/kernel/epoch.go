package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"cmp"
	"maps"
	"slices"
	"strconv"
	"strings"
)

type Process struct {
	Module    string
	Domain    string
	Profile   string
	Limits    values.Limits
	Needs     map[values.Need]bool
	Roles     []string
	Suspended bool
	Threads   []string
	End       *values.Ended
	LastCode  *int32
	Serving   bool
}

type Thread struct {
	Process   string
	State     values.State
	Suspended bool
	Waiting   bool
	Yielding  int
	Call      string
}

type Route struct {
	Consumer string
	Alias    string
}

type Link struct {
	Provider string
	Contract values.Contract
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

type Epoch struct {
	ID        string
	Policy    string
	Capacity  values.Capacity
	next      uint64
	Processes map[string]*Process
	Threads   map[string]*Thread
	Grants    map[string]values.Right
	Links     map[Route]*Link
	Leases    map[string]Lease
	Calls     map[string]*Call
	results   map[string][]byte
	staged    map[string]values.Staged
	asked     []values.Asked
	awaiting  map[string]bool
	unbound   map[string]values.Request
	forwarded map[string]string
	retiring  map[string]bool
	Ready     []string
}

func opened(id, policy string, capacity values.Capacity) Epoch {
	return Epoch{
		ID:        id,
		Policy:    policy,
		Capacity:  capacity,
		Processes: map[string]*Process{},
		Threads:   map[string]*Thread{},
		Grants:    map[string]values.Right{},
		Links:     map[Route]*Link{},
		Leases:    map[string]Lease{},
		Calls:     map[string]*Call{},
		results:   map[string][]byte{},
		staged:    map[string]values.Staged{},
		awaiting:  map[string]bool{},
		unbound:   map[string]values.Request{},
		forwarded: map[string]string{},
		retiring:  map[string]bool{},
	}
}

func ordered[V any](found map[string]V) []string {
	return slices.Sorted(maps.Keys(found))
}

func (epoch *Epoch) routes() []Route {
	return slices.SortedFunc(maps.Keys(epoch.Links), func(first, second Route) int {
		return cmp.Or(
			strings.Compare(first.Consumer, second.Consumer),
			strings.Compare(first.Alias, second.Alias),
		)
	})
}

func (epoch *Epoch) fresh(kind string) string {
	epoch.next++

	return epoch.ID + ":" + kind + ":" + strconv.FormatUint(epoch.next, 10)
}

func (epoch *Epoch) LiveThreads() int {
	live := 0

	for _, thread := range epoch.Threads {
		if thread.State != values.Terminated {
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

func (epoch *Epoch) reclaim(platform Platform) values.Failure {
	for _, id := range ordered(epoch.Processes) {
		process := epoch.Processes[id]

		if process.End != nil {
			continue
		}

		if failure := platform.Discard(process.Domain); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}
