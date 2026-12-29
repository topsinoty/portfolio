package kernel

import (
	"errors"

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

func (epoch *Epoch) controls(caller Caller, action string) bool {
	return caller.trusted() || epoch.Holds(caller.Process, processService, action)
}

func (epoch *Epoch) Grant(caller Caller, right values.Right) (string, error) {
	delegating := epoch.Holds(caller.Process, kernelService, "Grant")
	overreaching := caller.Process == right.Subject || right.Target == kernelService
	need := values.Need{Target: right.Target, Action: right.Action}

	switch {
	case !caller.trusted() && (!delegating || overreaching):
		return "", values.Denied
	case !epoch.isLive(right.Subject):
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

	if epoch.Holds(right.Subject, right.Target, right.Action) {
		return nil
	}

	refused := epoch.closeQueuedCalls(func(call *Call) bool {
		return call.Consumer == right.Subject &&
			call.Request.Service == right.Target && call.Request.Operation == right.Action
	}, platform)

	for _, other := range epoch.Grants {
		if other.Subject == right.Subject && other.Target == right.Target {
			return refused
		}
	}

	for _, route := range epoch.routes() {
		link, known := epoch.Links[route]

		if !known || route.Consumer != right.Subject || link.Contract.Service != right.Target {
			continue
		}

		refused = errors.Join(refused, epoch.closeLink(route, platform))
	}

	return refused
}
