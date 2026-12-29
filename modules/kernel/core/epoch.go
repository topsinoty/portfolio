package core

import (
	"errors"
	"strconv"

	"topsinoty.com/modules/contracts/values"
)

type Epoch struct {
	platform   Platform
	requests   Requests
	capacity   values.Capacity
	identities identities
	staged     map[string]values.Staged
	processes  processes
	rights     rights
	routes     routes
	leases     leases
	calls      calls
	turns      turns
}

func newEpoch(id string, capacity values.Capacity, platform Platform, requests Requests) *Epoch {
	return &Epoch{
		platform:   platform,
		requests:   requests,
		capacity:   capacity,
		identities: identities{epoch: id},
		staged:     map[string]values.Staged{},
		processes:  newProcesses(capacity.Threads - capacity.ControlThreads),
		rights:     newRights(),
		routes:     newRoutes(),
		leases:     newLeases(capacity),
		calls:      newCalls(),
	}
}

func (epoch *Epoch) discardDomains() error {
	var refused error

	for _, domain := range epoch.processes.liveDomains() {
		refused = errors.Join(refused, epoch.platform.Discard(domain))
	}

	return refused
}

type identities struct {
	epoch  string
	issued uint64
}

func (identities *identities) next(kind string) string {
	identities.issued++

	return identities.epoch + ":" + kind + ":" + strconv.FormatUint(identities.issued, 10)
}
