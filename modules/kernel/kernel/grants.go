package kernel

import "topsinoty.com/modules/contracts/values"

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
