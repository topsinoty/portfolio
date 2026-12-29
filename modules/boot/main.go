package main

import (
	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/core"
)

func init() {
	adapters.Export(core.New(adapters.System{}, adapters.Encoding{}))
}

func main() {}
