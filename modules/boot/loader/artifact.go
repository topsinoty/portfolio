package loader

import (
	"bytes"
	"encoding/binary"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

const (
	manifestSection = "os-manifest"
	bundleSection   = "os-bundle"
	customID        = 0
	importsID       = 10
	exportsID       = 11
)

var (
	magic          = []byte{0, 'a', 's', 'm'}
	componentLayer = []byte{0x0d, 0, 1, 0}
	moduleLayer    = []byte{1, 0, 0, 0}
)

func Pack(image, manifest []byte, bundles [][]byte) []byte {
	packed := append(bytes.Clone(image), section(customID, name(manifestSection), manifest)...)

	for _, bundle := range bundles {
		packed = append(packed, section(customID, name(bundleSection), bundle)...)
	}

	return packed
}

func section(id byte, contents ...[]byte) []byte {
	joined := bytes.Join(contents, []byte{})

	return slices.Concat([]byte{id}, size(len(joined)), joined)
}

func name(text string) []byte {
	return append(size(len(text)), text...)
}

func size(count int) []byte {
	return binary.AppendUvarint([]byte{}, uint64(count))
}

type parts struct {
	manifest []byte
	bundles  [][]byte
	image    []byte
	imports  map[string]bool
	exports  map[string]bool
}

func split(artifact []byte, most int) (parts, error) {
	found := parts{imports: map[string]bool{}, exports: map[string]bool{}}

	if len(artifact) > most {
		return found, values.Exhausted
	}

	header := reader{contents: artifact}

	if !bytes.Equal(header.take(4), magic) {
		return found, values.Invalid
	}

	layer := header.take(4)

	if bytes.Equal(layer, moduleLayer) {
		return found, values.Unsupported
	}

	if !bytes.Equal(layer, componentLayer) {
		return found, values.Invalid
	}

	manifests := 0
	kept := 0
	sections := reader{contents: artifact, at: header.at}

	for !sections.done() {
		start := sections.at
		id := sections.byte()
		contents := reader{contents: sections.take(sections.size())}

		switch id {
		case importsID:
			contents.names(found.imports, true)
		case exportsID:
			contents.names(found.exports, false)
		case customID:
			name := contents.name()

			if name != manifestSection && name != bundleSection {
				break
			}

			found.image = append(found.image, artifact[kept:start]...)
			kept = sections.at

			if name == manifestSection {
				manifests++
				found.manifest = contents.rest()
			} else {
				found.bundles = append(found.bundles, contents.rest())
			}
		}

		if sections.broken || contents.broken {
			return found, values.Invalid
		}
	}

	found.image = append(found.image, artifact[kept:]...)

	if manifests != 1 {
		return found, values.Invalid
	}

	return found, nil
}
