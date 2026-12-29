package main

import (
	"topsinoty.com/modules/supervisor/adapters"
	"topsinoty.com/modules/supervisor/core"
)

func init() {
	adapters.Export(core.New(adapters.Processes{}, adapters.Roles{}, adapters.Journal{}))
}

func main() {}
