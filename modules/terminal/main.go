package main

import (
	"topsinoty.com/lib/go/wire"
	"topsinoty.com/os/share/contracts/provide/application"
)

func init() {
	application.Exports.Show = wire.Serve0(show)
	application.Exports.Input = wire.Serve2(input)
	application.Exports.Finish = wire.Serve4(finish)
}

func main() {}
