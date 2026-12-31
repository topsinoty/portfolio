package main

import (
	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/core"
)

func init() {
	adapters.Export(core.Bootloader{Network: adapters.Network{}, Kernel: adapters.Kernel{}})
}

func main() {}
