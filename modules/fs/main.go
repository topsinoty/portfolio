package main

import (
	_ "embed"

	"topsinoty.com/modules/fs/adapters"
	"topsinoty.com/modules/fs/core"
	"topsinoty.com/modules/libauthpol"
)

//go:embed rules.toml
var rules []byte

func init() {
	authority := adapters.Authority{Policy: libauthpol.Parse(rules)}

	adapters.Export(core.New(adapters.Storage{}, authority))
}

func main() {}
