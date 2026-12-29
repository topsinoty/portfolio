package loader

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

const (
	ManifestSection = "os-manifest"
	BundleSection   = "os-bundle"
	typesPackage    = "os:types/"
	customID        = 0
	importsID       = 10
	exportsID       = 11
)

var (
	magic           = []byte{0, 'a', 's', 'm'}
	componentLayer  = []byte{0x0d, 0, 1, 0}
	moduleLayer     = []byte{1, 0, 0, 0}
	primitiveValues = []byte{
		0x7f, 0x7e, 0x7d, 0x7c, 0x7b, 0x7a, 0x79,
		0x78, 0x77, 0x76, 0x75, 0x74, 0x73, 0x64,
	}
)

type parts struct {
	manifest []byte
	bundles  [][]byte
	image    []byte
	imports  map[string]bool
	exports  map[string]bool
}

func Pin(contents []byte) string {
	digest := sha256.Sum256(contents)

	return "sha256:" + hex.EncodeToString(digest[:])
}

func Size(count int) []byte {
	return binary.AppendUvarint([]byte{}, uint64(count))
}

func Name(text string) []byte {
	return append(Size(len(text)), text...)
}

func Section(id byte, contents ...[]byte) []byte {
	joined := bytes.Join(contents, []byte{})

	return slices.Concat([]byte{id}, Size(len(joined)), joined)
}

func Pack(image, manifest []byte, bundles [][]byte) []byte {
	packed := append(bytes.Clone(image), Section(customID, Name(ManifestSection), manifest)...)

	for _, bundle := range bundles {
		packed = append(packed, Section(customID, Name(BundleSection), bundle)...)
	}

	return packed
}

func split(artifact []byte, most int) (parts, values.Failure) {
	found := parts{imports: map[string]bool{}, exports: map[string]bool{}}

	if len(artifact) > most {
		return found, values.Rejected(values.Exhausted)
	}

	header := reader{contents: artifact}

	if !bytes.Equal(header.take(4), magic) {
		return found, values.Rejected(values.Invalid)
	}

	layer := header.take(4)

	if bytes.Equal(layer, moduleLayer) {
		return found, values.Rejected(values.Unsupported)
	}

	if !bytes.Equal(layer, componentLayer) {
		return found, values.Rejected(values.Invalid)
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

			if name != ManifestSection && name != BundleSection {
				break
			}

			found.image = append(found.image, artifact[kept:start]...)
			kept = sections.at

			if name == ManifestSection {
				manifests++
				found.manifest = contents.rest()
			} else {
				found.bundles = append(found.bundles, contents.rest())
			}
		}

		if sections.broken || contents.broken {
			return found, values.Rejected(values.Invalid)
		}
	}

	found.image = append(found.image, artifact[kept:]...)

	if manifests != 1 {
		return found, values.Rejected(values.Invalid)
	}

	return found, values.Failure{}
}
