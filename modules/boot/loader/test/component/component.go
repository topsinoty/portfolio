package component

import (
	"bytes"
	"encoding/binary"
	"slices"
)

const (
	instanceKind   = 5
	instanceType   = 0x42
	fromExports    = 1
	instancesID    = 5
	typesID        = 7
	importsID      = 10
	exportsID      = 11
	customID       = 0
	plainName      = 0
	noDeclarations = 0
	untyped        = 0
)

var header = []byte{0, 'a', 's', 'm', 0x0d, 0, 1, 0}

func Image(imports, exports []string, padding int) []byte {
	imported := [][]byte{size(len(imports))}

	for _, wanted := range imports {
		imported = append(
			imported,
			[]byte{plainName},
			name(wanted),
			[]byte{instanceKind},
			size(0),
		)
	}

	instances := [][]byte{size(len(exports))}

	exported := [][]byte{size(len(exports))}

	for index, provided := range exports {
		instances = append(instances, []byte{fromExports}, size(0))
		exported = append(
			exported,
			[]byte{plainName},
			name(provided),
			[]byte{instanceKind},
			size(len(imports)+index),
			[]byte{untyped},
		)
	}

	return slices.Concat(
		header,
		section(typesID, size(1), []byte{instanceType, noDeclarations}),
		section(importsID, imported...),
		section(instancesID, instances...),
		section(exportsID, exported...),
		section(customID, name("padding"), bytes.Repeat([]byte{0}, padding)),
	)
}

func Pack(image, manifest []byte, bundles [][]byte) []byte {
	packed := slices.Concat(image, section(customID, name("os-manifest"), manifest))

	for _, bundle := range bundles {
		packed = append(packed, section(customID, name("os-bundle"), bundle)...)
	}

	return packed
}

func section(id byte, contents ...[]byte) []byte {
	joined := slices.Concat(contents...)

	return slices.Concat([]byte{id}, size(len(joined)), joined)
}

func name(text string) []byte {
	return append(size(len(text)), text...)
}

func size(count int) []byte {
	return binary.AppendUvarint([]byte{}, uint64(count))
}
