package adapters

import (
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/call/loader"
	"topsinoty.com/os/share/contracts/types"
)

type Applications struct{}

func (Applications) Open(application string) (string, error) {
	return wire.ID(loader.Open(types.ID(application)))
}

func (Applications) Show(process string) error {
	return wire.Ended(loader.Show(types.ProcessID(process)))
}

func (Applications) Input(process, text string, entered bool) error {
	return wire.Ended(loader.Input(entered, types.ProcessID(process), text))
}

func (Applications) Cancel(process string) error {
	return wire.Ended(loader.Cancel(types.ProcessID(process)))
}
