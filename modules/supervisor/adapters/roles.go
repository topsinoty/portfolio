package adapters

import (
	"topsinoty.com/lib/go/values"
	"topsinoty.com/lib/go/wire"
	"topsinoty.com/os/share/contracts/call/loader"
)

type Roles struct{}

func (Roles) Server(role values.Contract) (string, error) {
	instance, err := wire.Take(loader.Require(wire.ToContract(role)))

	if err != nil {
		return "", err
	}

	return wire.ID(loader.Locate(instance))
}

func (Roles) Start(role values.Contract) (string, error) {
	return wire.ID(loader.Require(wire.ToContract(role)))
}
