package core

import (
	"maps"

	"topsinoty.com/modules/contracts/values"
)

type lease struct {
	holder   string
	resource string
	amount   uint64
}

type leases struct {
	countLimit  int
	memoryLimit uint64
	held        map[string]lease
}

func newLeases(capacity values.Capacity) leases {
	return leases{
		countLimit:  capacity.Leases,
		memoryLimit: capacity.MemoryBytes,
		held:        map[string]lease{},
	}
}

func (leases *leases) reserve(id string, wanted lease, holderMemoryLimit uint64) error {
	if err := leases.requireCapacity(wanted, holderMemoryLimit); err != nil {
		return err
	}

	leases.held[id] = wanted

	return nil
}

func (leases *leases) requireCapacity(wanted lease, holderMemoryLimit uint64) error {
	exclusive := wanted.resource != values.Memory

	switch {
	case wanted.amount == 0:
		return values.Invalid
	case len(leases.held) >= leases.countLimit:
		return values.Exhausted
	case exclusive && wanted.amount != 1:
		return values.Invalid
	case exclusive && leases.isHeld(wanted.resource):
		return values.Busy
	case exclusive:
		return nil
	}

	byHolder, byAll := leases.memory(wanted.holder)

	if values.Saturating(byHolder, wanted.amount) > holderMemoryLimit ||
		values.Saturating(byAll, wanted.amount) > leases.memoryLimit {
		return values.Exhausted
	}

	return nil
}

func (leases *leases) isHeld(resource string) bool {
	for _, lease := range leases.held {
		if lease.resource == resource {
			return true
		}
	}

	return false
}

func (leases *leases) memory(holder string) (byHolder, byAll uint64) {
	for _, lease := range leases.held {
		if lease.resource != values.Memory {
			continue
		}

		byAll += lease.amount

		if lease.holder == holder {
			byHolder += lease.amount
		}
	}

	return byHolder, byAll
}

func (leases *leases) holdsExclusive(holder string) bool {
	for _, lease := range leases.held {
		if lease.holder == holder && lease.resource != values.Memory {
			return true
		}
	}

	return false
}

func (leases *leases) find(id string) (lease, error) {
	found, known := leases.held[id]

	if !known {
		return found, values.Closed
	}

	return found, nil
}

func (leases *leases) remove(id string) error {
	_, err := leases.find(id)
	delete(leases.held, id)

	return err
}

func (leases *leases) removeAllOf(holder string) {
	maps.DeleteFunc(leases.held, func(_ string, lease lease) bool {
		return lease.holder == holder
	})
}
