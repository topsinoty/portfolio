package main

import (
	"topsinoty.com/modules/display-manager/adapters"
	"topsinoty.com/modules/display-manager/core"
)

func init() {
	adapters.Export(core.New(adapters.Session{}, adapters.Applications{}, adapters.Journal{}))
}

func main() {}
