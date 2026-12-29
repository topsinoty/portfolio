package kernel

import "topsinoty.com/modules/contracts/values"

type Process struct {
	Domain    string
	Limits    values.Limits
	Needs     map[values.Need]bool
	Roles     []string
	Suspended bool
	Threads   []string
	End       *values.Ended
	LastCode  *int32
	Serving   bool
}

func (epoch *Epoch) isLive(process string) bool {
	found, known := epoch.Processes[process]

	return known && found.End == nil
}

func (epoch *Epoch) Stage(caller Caller, staged values.Staged) error {
	if !caller.trusted() {
		return values.Denied
	}

	epoch.staged[staged.Module] = staged

	return nil
}

func (epoch *Epoch) Spawn(caller Caller, module string, platform Platform) (string, error) {
	if !epoch.controls(caller, "Spawn") {
		return "", values.Denied
	}

	staged, known := epoch.staged[module]

	if !known {
		return "", values.Missing
	}

	if epoch.LiveThreads() >= epoch.ordinaryThreads() {
		return "", values.Exhausted
	}

	domain, err := platform.Prepare(staged.Profile, staged.Image)

	if err != nil {
		return "", err
	}

	process := epoch.fresh("process")
	thread := epoch.fresh("thread")

	needs := map[values.Need]bool{}

	for _, need := range staged.Needs {
		needs[need] = true
	}

	epoch.Processes[process] = &Process{
		Domain:    domain,
		Limits:    staged.Limits,
		Needs:     needs,
		Roles:     staged.Roles,
		Suspended: true,
		Threads:   []string{thread},
	}

	epoch.Threads[thread] = &Thread{Process: process, State: values.Suspended}

	return process, nil
}

func (epoch *Epoch) Wait(caller Caller, process string) (values.Ended, error) {
	if caller.is(process) {
		return values.Ended{}, values.Conflict
	}

	if !epoch.controls(caller, "Wait") {
		return values.Ended{}, values.Denied
	}

	found, known := epoch.Processes[process]

	if !known {
		return values.Ended{}, values.Missing
	}

	if found.End == nil {
		return values.Ended{}, values.Busy
	}

	return *found.End, nil
}
