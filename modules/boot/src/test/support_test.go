package boot_test

import (
	"encoding/binary"
	"os"
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/src/core"
)

const (
	profileAddress = "https://site/profile.toml"
	profilePath    = "../../../../os/boot/profile.toml"

	journalManifest = `name = "journal"
version = "1"
profile = "browser-component"
image-pin = "sha256:any"
imports = []
exports = [{ service = "os.journal#Journal", version = "0.5.0", pin = "a" }]
needs = [{ target = "os.process#Process", action = "Origin" }]
limits = { memory-bytes = 1000, threads = 1, outstanding-calls = 4 }
`
)

var header = []byte{0, 'a', 's', 'm', 0x0d, 0, 1, 0}

type network map[string][]byte

func (served network) Read(address string) ([]byte, error) {
	contents, found := served[address]

	if !found {
		return nil, values.Missing
	}

	return contents, nil
}

type kernel struct {
	handovers []core.Handover
	refusal   error
}

func (called *kernel) Initialize(handover core.Handover) error {
	called.handovers = append(called.handovers, handover)

	return called.refusal
}

func section(id byte, contents []byte) []byte {
	return slices.Concat([]byte{id}, binary.AppendUvarint(nil, uint64(len(contents))), contents)
}

func custom(name string, contents []byte) []byte {
	return section(0, slices.Concat(binary.AppendUvarint(nil, uint64(len(name))), []byte(name), contents))
}

func packed(manifest string) []byte {
	return slices.Concat(header, section(1, []byte{1, 2, 3}), custom("os-manifest", []byte(manifest)))
}

func served(t *testing.T, seeds map[string][]byte) network {
	t.Helper()

	declared, err := os.ReadFile(profilePath)

	if err != nil {
		t.Fatal(err)
	}

	found := network{profileAddress: declared}

	for address, contents := range seeds {
		found[address] = contents
	}

	return found
}

func powered(served network, refusal error) (core.Bootloader, *kernel) {
	called := &kernel{refusal: refusal}

	return core.Bootloader{Network: served, Kernel: called}, called
}

func command(seeds ...string) []string {
	arguments := []string{"--epoch", "epoch-1", "--profile", profileAddress}

	for _, seed := range seeds {
		arguments = append(arguments, "--seed", seed)
	}

	return append(arguments, "--init", "journal", "--", "--start", "fs")
}
