package main

import (
	_ "embed"

	"topsinoty.com/modules/fs/adapters"
	"topsinoty.com/modules/fs/core"
)

//go:embed rules.toml
var rules []byte

func init() {
	authority := adapters.NewAuthority(rules)

	adapters.Export(core.New(adapters.Storage{}, authority))
}

func main() {}
