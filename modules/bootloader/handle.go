package main

import "topsinoty.com/modules/bootloader/kernel"

type output = map[string]any

func keyed(key string) func(string, kernel.Failure) (any, kernel.Failure) {
	return func(value string, failure kernel.Failure) (any, kernel.Failure) {
		return output{key: value}, failure
	}
}

func named(text string, act func(string) (any, kernel.Failure)) (any, kernel.Failure) {
	checked, failure := field(text)
	if failure.Failed {
		return output{}, failure
	}
	return act(checked)
}

func done(failure kernel.Failure) (any, kernel.Failure) {
	return output{}, failure
}

func (boot *controller) handle(delivery kernel.Delivery, given arguments, platform kernel.Platform) (any, kernel.Failure) {
	caller := delivery.Caller
	epoch, failure := boot.kernel.Epoch()
	if failure.Failed {
		return output{}, failure
	}
	switch delivery.Service + " " + delivery.Operation {
	case "os.process#Process Inspect":
		return named(given.Target, func(target string) (any, kernel.Failure) {
			state, failure := epoch.Inspect(target)
			return keyed("state")(state.String(), failure)
		})
	case "os.process#Process Suspend":
		return named(given.Target, func(target string) (any, kernel.Failure) { return done(epoch.Suspend(caller, target)) })
	case "os.process#Process Resume":
		return named(given.Target, func(target string) (any, kernel.Failure) { return done(epoch.Resume(caller, target)) })
	case "os.process#Process Kill":
		return named(given.Process, func(process string) (any, kernel.Failure) { return done(epoch.Kill(caller, process, platform)) })
	case "os.process#Process Yield":
		return done(kernel.Failure{})
	case "os.process#Process Origin":
		found, failure := epoch.Origin(delivery.Thread)
		return output{"process": found.Process, "tick": found.Tick, "roles": found.Roles}, failure
	case "os.process#Process Wait":
		return named(given.Process, func(process string) (any, kernel.Failure) {
			ended, failure := epoch.Wait(caller, process)
			if !failure.Failed && ended == nil {
				return output{}, kernel.Rejected(kernel.Busy)
			}
			if failure.Failed {
				return output{}, failure
			}
			return output{"end": ended.End.String(), "code": ended.Code}, failure
		})
	case "os.process#Process ForkThread":
		return named(given.Process, func(process string) (any, kernel.Failure) {
			return named(given.Entry, func(entry string) (any, kernel.Failure) {
				return keyed("thread")(epoch.ForkThread(caller, process, entry, empty, platform))
			})
		})
	case "os.kernel#Kernel Grant":
		if given.Right == nil || given.Right.Subject == "" || given.Right.Target == "" || given.Right.Action == "" {
			return output{}, kernel.Rejected(kernel.Invalid)
		}
		return keyed("grant")(epoch.Grant(caller, kernel.Right{Subject: given.Right.Subject, Target: given.Right.Target, Action: given.Right.Action}))
	case "os.kernel#Kernel Revoke":
		return named(given.Grant, func(grant string) (any, kernel.Failure) { return done(epoch.Revoke(caller, grant, platform)) })
	case "os.kernel#Kernel Reserve":
		if given.Amount == nil {
			return output{}, kernel.Rejected(kernel.Invalid)
		}
		return named(given.Process, func(process string) (any, kernel.Failure) {
			return named(given.Resource, func(resource string) (any, kernel.Failure) {
				return keyed("lease")(epoch.Reserve(caller, process, resource, *given.Amount))
			})
		})
	case "os.kernel#Kernel Release":
		return named(given.Lease, func(lease string) (any, kernel.Failure) { return done(epoch.ReleaseLease(caller, lease)) })
	}
	if delivery.Service != "os.loader#Loader" {
		return output{}, kernel.Rejected(kernel.Denied)
	}
	return boot.handleLoader(delivery, given, epoch, platform)
}
