package adapters

import (
	"fmt"

	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/display-manager/core"
	"topsinoty.com/os/share/contracts/call/journal"
)

type Journal struct{}

func (Journal) RecordUnopened(window core.Window, refusal error) error {
	return wire.Ended(journal.Record("desktop", fmt.Sprintf(
		"%s of window %s was not opened: %s",
		window.Application,
		window.Key,
		wire.Described(refusal),
	)))
}
