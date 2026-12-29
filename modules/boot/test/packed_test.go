package boot_test

import (
	"encoding/base64"
	"fmt"
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
)

const (
	desktopRole = "os.displaymanager#DisplayManager"
	filesRole   = "os.files#Files"
	loaderRole  = "os.loader#Loader"
)

type imported struct {
	service string
	actions []string
}

const trapPolicy = `{"id": "desktop", "approve": [{"role": "os.files#Files", "target": "os.process#Process", "action": "Inspect"}, {"role": "os.files#Files", "target": "os.loader#Loader", "action": "Load"}], "facilities": []}`

func line(found values.Contract) string {
	return fmt.Sprintf(
		"{ service = '%s', version = '%s', pin = '%s' }",
		found.Service,
		found.Version,
		found.Pin,
	)
}

func packed(t *testing.T, name, service string, imports []imported, padding int) []byte {
	t.Helper()
	exported := release(t, service)
	bundles := [][]byte{exported.Bundle}

	var aliases, entries, needs []string

	for _, wanted := range imports {
		found := release(t, wanted.service)
		aliases = append(aliases, found.Interface)

		entries = append(
			entries,
			fmt.Sprintf(
				"{ alias = '%s', optional = false, contract = %s }",
				found.Interface,
				line(found.Contract),
			),
		)

		for _, action := range wanted.actions {
			needs = append(needs, fmt.Sprintf("{ target = '%s', action = '%s' }", wanted.service, action))
		}

		bundles = append(bundles, found.Bundle)
	}

	image := component.Image(aliases, []string{exported.Interface}, padding)
	manifest := fmt.Sprintf(
		"name = '%s'\nversion = '1.0.0'\nprofile = 'browser-component'\nimage-pin = '%s'\nimports = [%s]\nexports = [%s]\nneeds = [%s]\n\n[limits]\nmemory-bytes = 100\nthreads = 2\noutstanding-calls = 2\n",
		name,
		values.Pin(image),
		strings.Join(entries, ", "),
		line(exported.Contract),
		strings.Join(needs, ", "),
	)

	return loader.Pack(image, []byte(manifest), bundles)
}

func artifact(t *testing.T, imports []imported, padding int) []byte {
	t.Helper()

	return packed(t, "files", filesRole, imports, padding)
}

func filling(t *testing.T, service string, seeds ...[]byte) core.Plan {
	t.Helper()

	requested := emptyPlan()
	requested.Roles = []values.Contract{release(t, service).Contract}
	requested.Seeds = seeds

	return requested
}

func seeded(t *testing.T, seeds ...[]byte) core.Plan {
	t.Helper()

	return filling(t, filesRole, seeds...)
}

func desktopPlan(t *testing.T) core.Plan {
	t.Helper()

	return filling(t, desktopRole, packed(t, "desk", desktopRole, []imported{}, 0))
}

func carrying(artifact []byte) string {
	return `{"artifact":"` + base64.StdEncoding.EncodeToString(artifact) + `"}`
}
