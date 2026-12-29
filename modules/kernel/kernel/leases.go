package kernel

import "topsinoty.com/modules/contracts/values"

func (epoch *Epoch) Reserve(caller Caller, process, resource string, amount uint64) (string, values.Failure) {
	if !caller.is(process) && !caller.trusted() {
		return "", values.Rejected(values.Denied)
	}

	holder, known := epoch.Processes[process]

	switch {
	case !known:
		return "", values.Rejected(values.Missing)
	case holder.End != nil:
		return "", values.Rejected(values.Closed)
	case amount == 0:
		return "", values.Rejected(values.Invalid)
	case len(epoch.Leases) >= epoch.Capacity.Leases:
		return "", values.Rejected(values.Exhausted)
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
			return "", values.Rejected(values.Exhausted)
		}
	} else if amount != 1 {
		return "", values.Rejected(values.Invalid)
	} else if epoch.Reserved(resource) > 0 {
		return "", values.Rejected(values.Busy)
	}

	id := epoch.fresh("lease")
	epoch.Leases[id] = Lease{
		Process:  process,
		Resource: resource,
		Amount:   amount,
	}

	return id, values.Failure{}
}

func (epoch *Epoch) ReleaseLease(caller Caller, lease string) values.Failure {
	found, known := epoch.Leases[lease]

	if !known {
		return values.Rejected(values.Closed)
	}

	if !caller.is(found.Process) && !caller.trusted() {
		return values.Rejected(values.Denied)
	}

	delete(epoch.Leases, lease)

	return values.Failure{}
}
