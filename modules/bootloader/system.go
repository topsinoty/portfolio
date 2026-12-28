package main

import (
	"topsinoty.com/modules/bootloader/loader"
	"topsinoty.com/modules/contracts/values"
)

type System interface {
	loader.Kernel
	Initialize(epoch, policy string, capacity values.Capacity) values.Failure
	Halt(epoch string) values.Failure
	Run(budget uint64) (bool, values.Failure)
	Invoke(provider string, request values.Request) (string, values.Failure)
	Take(call string) ([]byte, bool, values.Failure)
	Abandon(call string) values.Failure
	Receive() (values.Asked, bool, values.Failure)
	Answer(call string, outcome []byte) values.Failure
	Probe() (values.Probed, values.Failure)
	Now() (uint64, values.Failure)
}
