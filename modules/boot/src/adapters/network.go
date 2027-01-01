package adapters

import (
	"github.com/topsinoty/topsi-lib/go/wire"
	"topsinoty.com/modules/boot/modules/bindings/network"
)

type Network struct{}

func (Network) Read(address string) ([]byte, error) {
	download, err := wire.ID(network.Open(address))

	if err != nil {
		return nil, err
	}

	var contents []byte

	for {
		next, err := wire.Take(network.Read(network.ID(download)))

		if err != nil {
			return nil, err
		}

		contents = append(contents, next.Data.Slice()...)

		if next.Done {
			return contents, nil
		}
	}
}
