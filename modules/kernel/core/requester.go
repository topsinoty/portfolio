package core

import "topsinoty.com/modules/contracts/values"

const KernelService = "os.kernel#Kernel"

type Requester struct {
	epoch   *Epoch
	process string
	thread  string
}

type Stamp struct {
	Process string
	Tick    uint64
	Roles   []string
}

func (requester Requester) Origin() (Stamp, error) {
	handled, handling := requester.epoch.calls.handledBy(requester.thread)

	if !handling {
		return Stamp{}, values.Missing
	}

	return Stamp{Process: handled.consumer, Tick: handled.tick, Roles: handled.roles}, nil
}

func (requester Requester) Inspect(target string) (values.State, error) {
	return requester.epoch.Inspect(target)
}

func (requester Requester) Suspend(target string) error {
	return requester.epoch.Suspend(target)
}

func (requester Requester) Resume(target string) error {
	return requester.epoch.Resume(target)
}

func (requester Requester) Kill(process string) error {
	return requester.epoch.Kill(process)
}

func (requester Requester) ForkThread(process, entry string) (string, error) {
	return requester.epoch.ForkThread(process, entry)
}

func (requester Requester) Wait(process string) (values.Ended, error) {
	if process == requester.process {
		return values.Ended{}, values.Conflict
	}

	return requester.epoch.Wait(process)
}

func (requester Requester) Grant(right values.Right) (string, error) {
	if right.Subject == requester.process || right.Target == KernelService {
		return "", values.Denied
	}

	return requester.epoch.Grant(right)
}

func (requester Requester) Revoke(grant string) error {
	deciding := values.Right{Subject: requester.process, Target: KernelService, Action: "Grant"}

	if !requester.epoch.rights.holds(deciding) {
		return values.Denied
	}

	if right, err := requester.epoch.rights.find(grant); err == nil && right.Subject == requester.process {
		return values.Denied
	}

	return requester.epoch.Revoke(grant)
}

func (requester Requester) Reserve(process, resource string, amount uint64) (string, error) {
	if process != requester.process {
		return "", values.Denied
	}

	return requester.epoch.Reserve(process, resource, amount)
}

func (requester Requester) Release(lease string) error {
	if held, err := requester.epoch.leases.find(lease); err == nil && held.holder != requester.process {
		return values.Denied
	}

	return requester.epoch.Release(lease)
}
