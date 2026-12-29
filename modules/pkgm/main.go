package main

import (
	_ "embed"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/libauthpol"
	"topsinoty.com/modules/pkgm/adapters"
	"topsinoty.com/modules/pkgm/core"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/provide/catalog"
	"topsinoty.com/os/share/contracts/provide/program"
)

//go:embed rules.toml
var rules []byte

func init() {
	authority := adapters.Authority{Policy: libauthpol.Parse(rules)}
	packages := core.New(adapters.Storage{}, adapters.Loader{}, authority)

	adapters.ExportPackages(packages)

	catalog.Exports.List = contracts.Serve0(listReleases)
	catalog.Exports.Get = contracts.Serve1(loader.GetRelease)

	program.Exports.Run = contracts.Serve2(command{packages: packages}.run)
}

func main() {}
