package main

import (
	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts"
	service "topsinoty.com/os/share/contracts/provide/boot"
)

func init() {
	served := &operations{controller: boot.New(system{})}

	service.Exports.Start = contracts.Serve4(served.start)
	service.Exports.Shutdown = contracts.Serve1(served.shutdown)
	service.Exports.Deliver = contracts.Serve2(served.deliver)
	service.Exports.Run = contracts.Serve1(served.run)
	service.Exports.Derive = contracts.Serve4(served.derive)
}

func main() {}
