package main

import (
	"topsinoty.com/modules/contracts"
	service "topsinoty.com/os/share/contracts/provide/display-manager"
)

func init() {
	service.Exports.OpenDesktop = contracts.Serve0(openDesktop)
	service.Exports.Open = contracts.Serve1(open)
	service.Exports.Place = contracts.Serve5(place)
	service.Exports.Minimize = contracts.Serve2(minimize)
	service.Exports.Focus = contracts.Serve1(focus)
	service.Exports.Close = contracts.Serve1(shut)
	service.Exports.Input = contracts.Serve3(input)
}

func main() {}
