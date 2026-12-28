package kernel

import "math"

const Memory = "memory"

func Saturating(first, second uint64) uint64 {
	if first > math.MaxUint64-second {
		return math.MaxUint64
	}
	return first + second
}

func (epoch *Epoch) Reserve(caller Caller, process, resource string, amount uint64) (string, Failure) {
	if !caller.is(process) && !caller.trusted() {
		return "", Rejected(Denied)
	}
	holder, known := epoch.Processes[process]
	switch {
	case !known:
		return "", Rejected(Missing)
	case holder.End != nil:
		return "", Rejected(Closed)
	case amount == 0:
		return "", Rejected(Invalid)
	case len(epoch.Leases) >= epoch.Capacity.Leases:
		return "", Rejected(Exhausted)
	}
	if resource == Memory {
		var held uint64
		for _, lease := range epoch.Leases {
			if lease.Process == process && lease.Resource == Memory {
				held += lease.Amount
			}
		}
		if Saturating(held, amount) > holder.Limits.MemoryBytes || Saturating(epoch.Reserved(Memory), amount) > epoch.Capacity.MemoryBytes {
			return "", Rejected(Exhausted)
		}
	} else if amount != 1 {
		return "", Rejected(Invalid)
	} else if epoch.Reserved(resource) > 0 {
		return "", Rejected(Busy)
	}
	id := epoch.fresh("lease")
	epoch.Leases[id] = Lease{Process: process, Resource: resource, Amount: amount}
	return id, Failure{}
}

func (epoch *Epoch) ReleaseLease(caller Caller, lease string) Failure {
	found, known := epoch.Leases[lease]
	if !known {
		return Rejected(Closed)
	}
	if !caller.is(found.Process) && !caller.trusted() {
		return Rejected(Denied)
	}
	delete(epoch.Leases, lease)
	return Failure{}
}
