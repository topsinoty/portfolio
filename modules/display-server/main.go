package main

import (
	_ "embed"

	"topsinoty.com/modules/display-server/adapters"
	"topsinoty.com/modules/display-server/core"
)

//go:embed rules.toml
var rules []byte

func init() {
	authority := adapters.NewAuthority(rules)

	adapters.Export(core.New(adapters.Files{}, adapters.Storage{}, adapters.Presentation{}, authority))
}

func main() {}
