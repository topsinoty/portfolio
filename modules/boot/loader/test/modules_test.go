package loader_test

import (
	"fmt"
	"strings"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
)

type imported struct {
	service  string
	optional bool
}

type spec struct {
	name    string
	imports []imported
	exports []string
	needs   []loader.Need
	threads int
}

var specA = spec{name: "a", exports: []string{"A"}, threads: 2}

func triple(service string) string {
	found := contract(service)

	return fmt.Sprintf(
		"{ service = '%s', version = '%s', pin = '%s' }",
		found.Service,
		found.Version,
		found.Pin,
	)
}

func manifest(described spec, image []byte) string {
	var imports, exports, needs []string

	for _, found := range described.imports {
		imports = append(
			imports,
			fmt.Sprintf(
				"{ alias = '%s', optional = %t, contract = %s }",
				iface(found.service),
				found.optional,
				triple(found.service),
			),
		)
	}

	for _, service := range described.exports {
		exports = append(exports, triple(service))
	}

	for _, need := range described.needs {
		needs = append(needs, fmt.Sprintf("{ target = '%s', action = '%s' }", need.Target, need.Action))
	}

	return fmt.Sprintf(
		"name = '%s'\nversion = '1.0.0'\nprofile = 'browser-component'\nimage-pin = '%s'\nimports = [%s]\nexports = [%s]\nneeds = [%s]\n\n[limits]\nmemory-bytes = 100\nthreads = %d\noutstanding-calls = 2\n",
		described.name,
		values.Pin(image),
		strings.Join(imports, ", "),
		strings.Join(exports, ", "),
		strings.Join(needs, ", "),
		described.threads,
	)
}

func artifact(described spec) []byte {
	var (
		imports, exports []string
		bundles          [][]byte
	)

	for _, found := range described.imports {
		imports = append(imports, iface(found.service))
		bundles = append(bundles, bundle(found.service))
	}

	for _, service := range described.exports {
		exports = append(exports, iface(service))
		bundles = append(bundles, bundle(service))
	}

	image := component.Image(imports, exports, 0)

	return component.Pack(image, []byte(manifest(described, image)), bundles)
}
