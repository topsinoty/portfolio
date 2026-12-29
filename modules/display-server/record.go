package main

import (
	"bytes"
	"encoding/json"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/os/share/contracts/types"
)

type record struct {
	FilesRevision string          `json:"files-revision"`
	Focused       *string         `json:"focused"`
	Revision      string          `json:"revision"`
	Terminals     types.Terminals `json:"terminals"`
	Windows       types.Windows   `json:"windows"`
}

func pin(kept record) string {
	kept.Revision = ""

	return values.Pin(values.Encode(kept))
}

func seal(kept record, filesRevision string) (string, []byte, bool) {
	kept.FilesRevision = filesRevision
	kept.Revision = pin(kept)

	return kept.Revision, values.Encode(kept), complete(kept.Windows, kept.Terminals, kept.Focused)
}

func read(data []byte) (record, bool) {
	var kept record

	if json.Unmarshal(data, &kept) != nil {
		return kept, false
	}

	unchanged := bytes.Equal(values.Encode(kept), data) && pin(kept) == kept.Revision

	return kept, unchanged && complete(kept.Windows, kept.Terminals, kept.Focused)
}
