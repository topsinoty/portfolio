package kernel

import "topsinoty.com/modules/contracts/values"

type Lease struct {
	Process  string
	Resource string
	Amount   uint64
}

func (epoch *Epoch) Reserve(caller Caller, process, resource string, amount uint64) (string, error) {
	if !caller.is(process) && !caller.trusted() {
		return "", values.Denied
	}

	holder, known := epoch.Processes[process]

	switch {
	case !known:
		return "", values.Missing
	case holder.End != nil:
		return "", values.Closed
	case amount == 0:
		return "", values.Invalid
	case len(epoch.Leases) >= epoch.Capacity.Leases:
		return "", values.Exhausted
	}

	if resource == values.Memory {
		var held uint64

		for _, lease := range epoch.Leases {
			if lease.Process == process && lease.Resource == values.Memory {
				held += lease.Amount
			}
		}

		if values.Saturating(held, amount) > holder.Limits.MemoryBytes ||
			values.Saturating(epoch.Reserved(values.Memory), amount) > epoch.Capacity.MemoryBytes {
			return "", values.Exhausted
		}
	} else if amount != 1 {
		return "", values.Invalid
	} else if epoch.Reserved(resource) > 0 {
		return "", values.Busy
	}

	id := epoch.fresh("lease")
	epoch.Leases[id] = Lease{
		Process:  process,
		Resource: resource,
		Amount:   amount,
	}

	return id, nil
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

func (epoch *Epoch) ReleaseLease(caller Caller, lease string) error {
	found, known := epoch.Leases[lease]

	if !known {
		return values.Closed
	}

	if !caller.is(found.Process) && !caller.trusted() {
		return values.Denied
	}

	delete(epoch.Leases, lease)

	return nil
}
