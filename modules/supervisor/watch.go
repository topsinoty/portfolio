package main

import (
	"fmt"
	"maps"
	"slices"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/call/process"
	"topsinoty.com/os/share/contracts/types"
)

type observation struct {
	target   types.ProcessID
	interval uint64
	deadline uint64
	role     cm.Option[types.Contract]
}

var (
	issued  uint64
	watches = map[types.ID]observation{}
)

func watch(interval types.Amount, target types.ProcessID, role cm.Option[types.Contract]) (types.ID, error) {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return "", err
	}

	if types.ProcessID(origin.Process) != target {
		return "", values.Denied
	}

	deadline, err := values.Deadline(uint64(origin.Tick), uint64(interval))

	if err != nil {
		return "", err
	}

	if contract := role.Some(); contract != nil {
		if err := fills(target, *contract); err != nil {
			return "", err
		}
	}

	issued++
	id := types.ID(fmt.Sprintf("watch-%d", issued))

	watches[id] = observation{
		target:   target,
		interval: uint64(interval),
		deadline: deadline,
		role:     role,
	}

	return id, nil
}

func fills(caller types.ProcessID, role types.Contract) error {
	instance, err := wire.Take(loader.Require(role))

	if err != nil {
		return err
	}

	filling, err := wire.Take(loader.Locate(instance))

	if err != nil {
		return err
	}

	if filling != caller {
		return values.Denied
	}

	return nil
}

func progress(id types.ID) error {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return err
	}

	found, err := owned(origin.Process, id)

	if err != nil {
		return err
	}

	found.deadline, err = values.Deadline(uint64(origin.Tick), found.interval)

	if err != nil {
		return err
	}

	watches[id] = found

	return nil
}

func unwatch(id types.ID) error {
	origin, err := wire.Take(process.Origin())

	if err != nil {
		return err
	}

	if _, err := owned(origin.Process, id); err != nil {
		return err
	}

	delete(watches, id)

	return nil
}

func owned(caller types.ID, id types.ID) (observation, error) {
	found, present := watches[id]

	if !present {
		return found, values.Missing
	}

	if types.ID(found.target) != caller {
		return found, values.Denied
	}

	return found, nil
}

func takeExpired(tick uint64) []observation {
	var expired []observation

	for _, id := range slices.Sorted(maps.Keys(watches)) {
		if found := watches[id]; found.deadline <= tick {
			expired = append(expired, found)

			delete(watches, id)
		}
	}

	return expired
}
