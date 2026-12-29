package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/provide/catalog"
	"topsinoty.com/os/share/contracts/provide/packages"
	"topsinoty.com/os/share/contracts/provide/program"
)

func init() {
	packages.Exports.Install = contracts.Serve1(installPackage)
	packages.Exports.ListInstalled = contracts.Serve0(listPackages)
	packages.Exports.Describe = contracts.Serve1(describePackage)
	packages.Exports.Start = contracts.Serve1(startPackage)
	packages.Exports.Remove = contracts.Serve1(removePackage)

	catalog.Exports.List = contracts.Serve0(listReleases)
	catalog.Exports.Get = contracts.Serve1(loader.GetRelease)

	program.Exports.Run = contracts.Serve2(run)
}

func main() {}
