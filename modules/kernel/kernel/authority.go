package kernel

import (
	"topsinoty.com/modules/contracts/values"
)

const (
	kernelService  = "os.kernel#Kernel"
	processService = "os.process#Process"
)

func (epoch *Epoch) Holds(subject, target, action string) bool {
	for _, right := range epoch.Grants {
		if right.Subject == subject && right.Target == target && right.Action == action {
			return true
		}
	}

	return false
}

func (epoch *Epoch) live(process string) bool {
	found, known := epoch.Processes[process]

	return known && found.End == nil
}

func (epoch *Epoch) Grant(caller Caller, right values.Right) (string, error) {
	delegating := epoch.Holds(caller.Process, kernelService, "Grant")
	overreaching := caller.Process == right.Subject || right.Target == kernelService
	need := values.Need{Target: right.Target, Action: right.Action}

	switch {
	case !caller.trusted() && (!delegating || overreaching):
		return "", values.Denied
	case !epoch.live(right.Subject):
		return "", values.Missing
	case !epoch.Processes[right.Subject].Needs[need]:
		return "", values.Denied
	}

	id := epoch.fresh("grant")
	epoch.Grants[id] = right

	return id, nil
}

func (epoch *Epoch) Revoke(caller Caller, grant string, platform Platform) error {
	deciding := !caller.trusted()

	if deciding && !epoch.Holds(caller.Process, kernelService, "Grant") {
		return values.Denied
	}

	right, known := epoch.Grants[grant]

	if !known {
		return values.Missing
	}

	if deciding && caller.Process == right.Subject {
		return values.Denied
	}

	delete(epoch.Grants, grant)

	for _, other := range epoch.Grants {
		if other.Subject == right.Subject && other.Target == right.Target {
			return nil
		}
	}

	for _, route := range epoch.routes() {
		link, known := epoch.Links[route]

		if !known || route.Consumer != right.Subject || link.Contract.Service != right.Target {
			continue
		}

		if err := epoch.closeLink(route, platform); err != nil {
			return err
		}
	}

	return nil
}

func (epoch *Epoch) Link(
	caller Caller,
	consumer, provider, alias string,
	contract values.Contract,
) error {
	if !caller.trusted() {
		return values.Denied
	}

	if !epoch.live(consumer) || !epoch.live(provider) && !values.Served(provider) {
		return values.Missing
	}

	route := Route{Consumer: consumer, Alias: alias}

	if _, taken := epoch.Links[route]; taken {
		return values.Conflict
	}

	epoch.Links[route] = &Link{Provider: provider, Contract: contract}

	return nil
}

func (epoch *Epoch) Unlink(caller Caller, consumer, alias string, platform Platform) error {
	if !caller.trusted() {
		return values.Denied
	}

	route := Route{Consumer: consumer, Alias: alias}

	if _, known := epoch.Links[route]; !known {
		return values.Missing
	}

	return epoch.closeLink(route, platform)
}

func (epoch *Epoch) closeProcessLinks(process string, platform Platform) error {
	for _, route := range epoch.routes() {
		link, known := epoch.Links[route]

		if !known || route.Consumer != process && link.Provider != process {
			continue
		}

		if err := epoch.closeLink(route, platform); err != nil {
			return err
		}

		if epoch.live(route.Consumer) {
			epoch.Links[route] = &Link{Provider: values.AbsentProvider, Contract: link.Contract}
		}
	}

	return epoch.failCallsTo(process, platform)
}

func (epoch *Epoch) exclusive(process string) bool {
	for _, lease := range epoch.Leases {
		if lease.Process == process && lease.Resource != values.Memory {
			return true
		}
	}

	return false
}

func (epoch *Epoch) Retarget(caller Caller, from, to string) error {
	if !caller.trusted() {
		return values.Denied
	}

	succeeded := to != values.AbsentProvider

	if !epoch.live(from) || succeeded && !epoch.live(to) {
		return values.Missing
	}

	if succeeded && epoch.exclusive(from) {
		return values.Busy
	}

	for _, link := range epoch.Links {
		if link.Provider == from {
			link.Provider = to
		}
	}

	epoch.retiring[from] = true

	return nil
}
