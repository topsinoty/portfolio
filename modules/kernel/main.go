package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/kernel/kernel"
	control "topsinoty.com/os/share/contracts/provide/kernel"
	"topsinoty.com/os/share/contracts/provide/process"
)

var service = &kernel.Service{Kernel: &kernel.Kernel{}, Platform: host{}}

func init() {
	control.Exports.Initialize = contracts.Serve3(initialize)
	control.Exports.Halt = contracts.Serve1(halt)
	control.Exports.Run = contracts.Serve1(run)
	control.Exports.Stage = contracts.Serve6(stage)
	control.Exports.Grant = contracts.Serve1(grant)
	control.Exports.Revoke = contracts.Serve1(revoke)
	control.Exports.Reserve = contracts.Serve3(reserve)
	control.Exports.Release = contracts.Serve1(release)
	control.Exports.Link = contracts.Serve4(link)
	control.Exports.Unlink = contracts.Serve2(unlink)
	control.Exports.Retarget = contracts.Serve2(retarget)
	control.Exports.Invoke = contracts.Serve4(invoke)
	control.Exports.Take = contracts.Serve1(take)
	control.Exports.Abandon = contracts.Serve1(abandon)
	control.Exports.Receive = contracts.Serve0(receive)
	control.Exports.Answer = contracts.Serve2(answer)
	control.Exports.Forward = contracts.Serve2(forward)

	process.Exports.Spawn = contracts.Serve1(spawn)
	process.Exports.ForkThread = contracts.Serve2(forkThread)
	process.Exports.Resume = contracts.Serve1(resume)
	process.Exports.Suspend = contracts.Serve1(suspend)
	process.Exports.Yield = contracts.Serve0(yield)
	process.Exports.Wait = contracts.Serve1(wait)
	process.Exports.Inspect = contracts.Serve1(inspect)
	process.Exports.Kill = contracts.Serve1(kill)
	process.Exports.Origin = contracts.Serve0(origin)
}

func main() {}
