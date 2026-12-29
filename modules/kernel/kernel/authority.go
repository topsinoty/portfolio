package kernel

import (
	"topsinoty.com/modules/contracts/input"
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

func (epoch *Epoch) Grant(caller Caller, right values.Right) (string, values.Failure) {
	delegating := epoch.Holds(caller.Process, kernelService, "Grant")
	overreaching := caller.Process == right.Subject || right.Target == kernelService
	need := values.Need{Target: right.Target, Action: right.Action}

	switch {
	case !caller.trusted() && (!delegating || overreaching):
		return "", values.Rejected(values.Denied)
	case input.Validate.Struct(right) != nil:
		return "", values.Rejected(values.Invalid)
	case !epoch.live(right.Subject):
		return "", values.Rejected(values.Missing)
	case !epoch.Processes[right.Subject].Needs[need]:
		return "", values.Rejected(values.Denied)
	}

	id := epoch.fresh("grant")
	epoch.Grants[id] = right

	return id, values.Failure{}
}

func (epoch *Epoch) Revoke(caller Caller, grant string, platform Platform) values.Failure {
	deciding := !caller.trusted()

	if deciding && !epoch.Holds(caller.Process, kernelService, "Grant") {
		return values.Rejected(values.Denied)
	}

	right, known := epoch.Grants[grant]

	if !known {
		return values.Rejected(values.Missing)
	}

	if deciding && caller.Process == right.Subject {
		return values.Rejected(values.Denied)
	}

	delete(epoch.Grants, grant)

	for _, other := range epoch.Grants {
		if other.Subject == right.Subject && other.Target == right.Target {
			return values.Failure{}
		}
	}

	for _, route := range epoch.routes() {
		link, known := epoch.Links[route]

		if !known || route.Consumer != right.Subject || link.Contract.Service != right.Target {
			continue
		}

		if failure := epoch.closeLink(route, platform); failure.Failed {
			return failure
		}
	}

	return values.Failure{}
}

func (epoch *Epoch) Link(
	caller Caller,
	consumer, provider, alias string,
	contract values.Contract,
) values.Failure {
	if !caller.trusted() {
		return values.Rejected(values.Denied)
	}

	if !epoch.live(consumer) || !epoch.live(provider) && !values.Served(provider) {
		return values.Rejected(values.Missing)
	}

	route := Route{Consumer: consumer, Alias: alias}

	if _, taken := epoch.Links[route]; taken {
		return values.Rejected(values.Conflict)
	}

	epoch.Links[route] = &Link{Provider: provider, Contract: contract}

	return values.Failure{}
}

func (epoch *Epoch) Unlink(caller Caller, consumer, alias string, platform Platform) values.Failure {
	if !caller.trusted() {
		return values.Rejected(values.Denied)
	}

	route := Route{Consumer: consumer, Alias: alias}

	if _, known := epoch.Links[route]; !known {
		return values.Rejected(values.Missing)
	}

	return epoch.closeLink(route, platform)
}

func (epoch *Epoch) closeProcessLinks(process string, platform Platform) values.Failure {
	for _, route := range epoch.routes() {
		link, known := epoch.Links[route]

		if !known || route.Consumer != process && link.Provider != process {
			continue
		}

		if failure := epoch.closeLink(route, platform); failure.Failed {
			return failure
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

func (epoch *Epoch) Retarget(caller Caller, from, to string) values.Failure {
	if !caller.trusted() {
		return values.Rejected(values.Denied)
	}

	if !epoch.live(from) || !epoch.live(to) {
		return values.Rejected(values.Missing)
	}

	if epoch.exclusive(from) {
		return values.Rejected(values.Busy)
	}

	for _, link := range epoch.Links {
		if link.Provider == from {
			link.Provider = to
		}
	}

	epoch.retiring[from] = true

	return values.Failure{}
}
