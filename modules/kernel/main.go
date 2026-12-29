package main

import (
	"topsinoty.com/modules/kernel/adapters"
	"topsinoty.com/modules/kernel/core"
)

func init() {
	kernel := core.New(adapters.Platform{}, adapters.Requests{})

	adapters.ExportKernel(kernel)
	adapters.ExportProcess(kernel)
}

func main() {}
