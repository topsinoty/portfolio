//go:generate go run github.com/topsinoty/topsi-lib/go/cmd/bind
package main

import (
	"topsinoty.com/modules/boot/src/adapters"
	"topsinoty.com/modules/boot/src/core"
)

func init() {
	adapters.Export(core.Bootloader{Network: adapters.Network{}, Kernel: adapters.Kernel{}})
}

func main() {}
