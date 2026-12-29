package values

import (
	"crypto/sha256"
	"encoding/hex"
)

func Pin(contents []byte) string {
	digest := sha256.Sum256(contents)

	return "sha256:" + hex.EncodeToString(digest[:])
}
