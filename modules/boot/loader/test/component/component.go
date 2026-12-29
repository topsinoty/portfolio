package component

import (
	"bytes"
	"slices"

	"topsinoty.com/modules/boot/loader"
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
	imported := [][]byte{loader.Size(len(imports))}

	for _, name := range imports {
		imported = append(
			imported,
			[]byte{plainName},
			loader.Name(name),
			[]byte{instanceKind},
			loader.Size(0),
		)
	}

	instances := [][]byte{loader.Size(len(exports))}

	exported := [][]byte{loader.Size(len(exports))}

	for index, name := range exports {
		instances = append(instances, []byte{fromExports}, loader.Size(0))
		exported = append(
			exported,
			[]byte{plainName},
			loader.Name(name),
			[]byte{instanceKind},
			loader.Size(len(imports)+index),
			[]byte{untyped},
		)
	}

	return slices.Concat(
		header,
		loader.Section(typesID, loader.Size(1), []byte{instanceType, noDeclarations}),
		loader.Section(importsID, imported...),
		loader.Section(instancesID, instances...),
		loader.Section(exportsID, exported...),
		loader.Section(customID, loader.Name("padding"), bytes.Repeat([]byte{0}, padding)),
	)
}
