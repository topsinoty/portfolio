package kernel

const kernelService = "os.kernel#Kernel"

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

func (epoch *Epoch) Grant(caller Caller, right Right) (string, Failure) {
	allowed := caller.trusted() || caller.Process != right.Subject && right.Target != kernelService && epoch.Holds(caller.Process, kernelService, "Grant")
	switch {
	case !allowed:
		return "", Rejected(Denied)
	case right.Subject == "" || right.Target == "" || right.Action == "":
		return "", Rejected(Invalid)
	case !epoch.live(right.Subject):
		return "", Rejected(Missing)
	case !epoch.Processes[right.Subject].Needs[Need{Target: right.Target, Action: right.Action}]:
		return "", Rejected(Denied)
	}
	id := epoch.fresh("grant")
	epoch.Grants[id] = right
	return id, Failure{}
}

func (epoch *Epoch) Revoke(caller Caller, grant string, platform Platform) Failure {
	deciding := !caller.trusted()
	if deciding && !epoch.Holds(caller.Process, kernelService, "Grant") {
		return Rejected(Denied)
	}
	right, known := epoch.Grants[grant]
	if !known {
		return Rejected(Missing)
	}
	if deciding && caller.Process == right.Subject {
		return Rejected(Denied)
	}
	delete(epoch.Grants, grant)
	for _, other := range epoch.Grants {
		if other.Subject == right.Subject && other.Target == right.Target {
			return Failure{}
		}
	}
	for _, route := range epoch.routes() {
		if route.Consumer == right.Subject && epoch.Links[route].Contract.Service == right.Target {
			if failure := epoch.closeLink(route, platform); failure.Failed {
				return failure
			}
		}
	}
	return Failure{}
}

func (epoch *Epoch) Link(caller Caller, consumer, provider, alias string, contract Contract) Failure {
	if !caller.trusted() {
		return Rejected(Denied)
	}
	if !epoch.live(consumer) || !epoch.live(provider) && !Served(provider) {
		return Rejected(Missing)
	}
	route := Route{Consumer: consumer, Alias: alias}
	if _, taken := epoch.Links[route]; taken {
		return Rejected(Conflict)
	}
	epoch.Links[route] = &Link{Provider: provider, Contract: contract}
	return Failure{}
}

func (epoch *Epoch) Unlink(caller Caller, consumer, alias string, platform Platform) Failure {
	if !caller.trusted() {
		return Rejected(Denied)
	}
	route := Route{Consumer: consumer, Alias: alias}
	if _, known := epoch.Links[route]; !known {
		return Rejected(Missing)
	}
	return epoch.closeLink(route, platform)
}

func (epoch *Epoch) closeProcessLinks(process string, platform Platform) Failure {
	for _, route := range epoch.routes() {
		link, known := epoch.Links[route]
		if known && (route.Consumer == process || link.Provider == process) {
			if failure := epoch.closeLink(route, platform); failure.Failed {
				return failure
			}
		}
	}
	return epoch.failCallsTo(process, platform)
}

func (epoch *Epoch) Retarget(caller Caller, from, to string) Failure {
	if !caller.trusted() {
		return Rejected(Denied)
	}
	if !epoch.live(to) {
		return Rejected(Missing)
	}
	for _, link := range epoch.Links {
		if link.Provider == from {
			link.Provider = to
		}
	}
	return Failure{}
}
