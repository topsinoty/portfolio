//go:build tinygo.wasm

package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/session/build/gen/os/types/types"
)

type record struct {
	FilesRevision string          `json:"files_revision"`
	Focused       *string         `json:"focused"`
	Revision      string          `json:"revision"`
	Terminals     types.Terminals `json:"terminals"`
	Windows       types.Windows   `json:"windows"`
}

func whole(kept record) bool {
	var keys, owners []string
	for _, window := range kept.Windows.Slice() {
		keys = append(keys, string(window.Key))
	}
	for _, terminal := range kept.Terminals.Slice() {
		owners = append(owners, string(terminal.WindowKey))
	}
	return contracts.Complete(keys, owners, kept.Focused)
}

func pin(kept record) (string, error) {
	kept.Revision = ""
	body, failure := json.Marshal(kept)
	digest := sha256.Sum256(body)
	return "sha256:" + hex.EncodeToString(digest[:]), failure
}

func commit(kept record, filesRevision string) ([]byte, bool) {
	kept.FilesRevision = filesRevision
	revision, failure := pin(kept)
	kept.Revision = revision
	body, broken := json.Marshal(kept)
	return body, whole(kept) && failure == nil && broken == nil
}

func read(data []byte) (record, bool) {
	var kept record
	if json.Unmarshal(data, &kept) != nil {
		return kept, false
	}
	canonical, failure := json.Marshal(kept)
	revision, unpinned := pin(kept)
	return kept, failure == nil && unpinned == nil && bytes.Equal(canonical, data) && revision == kept.Revision && whole(kept)
}
