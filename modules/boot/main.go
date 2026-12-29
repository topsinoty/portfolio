package main

import (
	"topsinoty.com/modules/contracts"
	"topsinoty.com/os/share/contracts/provide/boot"
)

func init() {
	boot.Exports.Start = contracts.Serve4(start)
	boot.Exports.Shutdown = contracts.Serve1(shutdown)
	boot.Exports.Deliver = contracts.Serve2(deliver)
	boot.Exports.Run = contracts.Serve1(run)
	boot.Exports.Derive = contracts.Serve4(derive)
}

func main() {}
