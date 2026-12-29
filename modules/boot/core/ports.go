package core

import (
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type System interface {
	loader.Kernel
	Initialize(epoch, policy string, capacity values.Capacity) error
	Halt(epoch string) error
	Run(budget uint64) (bool, error)
	Abandon(call string) error
	Probe() (values.Probed, error)
	Now() (uint64, error)
}
