package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/provide/application"
)

func init() {
	application.Exports.Show = contracts.Serve0(show)
	application.Exports.Input = contracts.Serve2(input)
	application.Exports.Finish = contracts.Serve4(finish)
}

func main() {}
