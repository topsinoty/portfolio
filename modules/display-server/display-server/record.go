package displayserver

import (
	"bytes"
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

type Record struct {
	FilesRevision string          `json:"files-revision"`
	Focused       *string         `json:"focused"`
	Revision      string          `json:"revision"`
	Terminals     types.Terminals `json:"terminals"`
	Windows       types.Windows   `json:"windows"`
}

func pin(kept Record) string {
	kept.Revision = ""

	return values.Pin(values.Encode(kept))
}

func Commit(kept Record, filesRevision string) (string, []byte, bool) {
	kept.FilesRevision = filesRevision
	kept.Revision = pin(kept)

	return kept.Revision, values.Encode(kept), Complete(kept.Windows, kept.Terminals, kept.Focused)
}

func Read(data []byte) (Record, bool) {
	var kept Record

	if json.Unmarshal(data, &kept) != nil {
		return kept, false
	}

	unchanged := bytes.Equal(values.Encode(kept), data) && pin(kept) == kept.Revision

	return kept, unchanged && Complete(kept.Windows, kept.Terminals, kept.Focused)
}
