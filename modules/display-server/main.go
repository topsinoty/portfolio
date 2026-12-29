package main

import (
	_ "embed"

	"topsinoty.com/modules/display-server/adapters"
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/modules/libauthpol"
)

//go:embed rules.toml
var rules []byte

func init() {
	authority := adapters.Authority{Policy: libauthpol.Parse(rules)}

	adapters.Export(core.New(adapters.Files{}, adapters.Storage{}, adapters.Presentation{}, authority))
}

func main() {}
