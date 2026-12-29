package displayserver

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"

	"topsinoty.com/os/share/contracts/types"
)

type Record struct {
	FilesRevision string          `json:"files-revision"`
	Focused       *string         `json:"focused"`
	Revision      string          `json:"revision"`
	Terminals     types.Terminals `json:"terminals"`
	Windows       types.Windows   `json:"windows"`
}

func pin(kept Record) (string, error) {
	kept.Revision = ""
	body, failure := json.Marshal(kept)
	digest := sha256.Sum256(body)

	return "sha256:" + hex.EncodeToString(digest[:]), failure
}

func Commit(kept Record, filesRevision string) (string, []byte, bool) {
	kept.FilesRevision = filesRevision
	revision, failure := pin(kept)
	kept.Revision = revision
	body, broken := json.Marshal(kept)

	encoded := failure == nil && broken == nil

	return revision, body, encoded && Complete(kept.Windows, kept.Terminals, kept.Focused)
}

func Read(data []byte) (Record, bool) {
	var kept Record

	if json.Unmarshal(data, &kept) != nil {
		return kept, false
	}

	canonical, failure := json.Marshal(kept)
	revision, unpinned := pin(kept)

	encoded := failure == nil && unpinned == nil
	unchanged := bytes.Equal(canonical, data) && revision == kept.Revision

	return kept, encoded && unchanged && Complete(kept.Windows, kept.Terminals, kept.Focused)
}
