package core

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (epoch *Epoch) Grant(right values.Right) (string, error) {
	subject, err := epoch.processes.findLive(right.Subject)

	if err != nil {
		return "", values.Missing
	}

	if !slices.Contains(subject.needs, values.Need{Target: right.Target, Action: right.Action}) {
		return "", values.Denied
	}

	grant := epoch.identities.next("grant")
	epoch.rights.add(grant, right)

	return grant, nil
}

func (epoch *Epoch) Revoke(grant string) error {
	right, err := epoch.rights.remove(grant)

	if err != nil {
		return err
	}

	if epoch.rights.holds(right) {
		return nil
	}

	if !epoch.rights.reaches(right.Subject, right.Target) {
		epoch.routes.removeAllTo(right.Subject, right.Target)
	}

	return epoch.closeQueuedCalls(right.Subject, func(call call) bool {
		return call.request.Service == right.Target && call.request.Operation == right.Action
	})
}

func (epoch *Epoch) Link(consumer, provider, alias string, contract values.Contract) error {
	provided := values.Served(provider) || epoch.processes.isLive(provider)

	if !provided || !epoch.processes.isLive(consumer) {
		return values.Missing
	}

	return epoch.routes.add(
		route{consumer: consumer, alias: alias},
		link{provider: provider, service: contract.Service},
	)
}

func (epoch *Epoch) Unlink(consumer, alias string) error {
	closed := route{consumer: consumer, alias: alias}

	if err := epoch.routes.remove(closed); err != nil {
		return err
	}

	return epoch.closeQueuedCalls(consumer, func(call call) bool { return call.alias == alias })
}

func (epoch *Epoch) Retarget(from, to string) error {
	succeeded := to != values.AbsentProvider

	if !epoch.processes.isLive(from) || succeeded && !epoch.processes.isLive(to) {
		return values.Missing
	}

	if succeeded && epoch.leases.holdsExclusive(from) {
		return values.Busy
	}

	epoch.routes.redirect(from, to)
	epoch.processes.retire(from)

	return nil
}

func (epoch *Epoch) Reserve(process, resource string, amount uint64) (string, error) {
	holder, err := epoch.processes.findLive(process)

	if err != nil {
		return "", err
	}

	wanted := lease{holder: process, resource: resource, amount: amount}

	id := epoch.identities.next("lease")

	if err := epoch.leases.reserve(id, wanted, holder.limits.MemoryBytes); err != nil {
		return "", err
	}

	return id, nil
}

func (epoch *Epoch) Release(lease string) error {
	return epoch.leases.remove(lease)
}
