package boot_test

import (
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
)

const root = "../../.."

func Test_f05_v01_the_trusted_base_lists_each_privilege_owner_and_enforcement_and_every_owner_exists(
	t *testing.T,
) {
	_, table, found := strings.Cut(string(shipped(t, "docs/deployment.md")), "## Trusted base")

	if !found {
		t.Fatal("no trusted base")
	}

	var owners []string

	for line := range strings.Lines(table) {
		cells := strings.Split(line, "|")

		if len(cells) != 5 || !strings.Contains(cells[1], "`") {
			continue
		}

		owner := strings.Trim(cells[1], " `")
		_, missing := os.Stat(filepath.Join(root, owner))

		if missing != nil || strings.TrimSpace(cells[2]) == "" || strings.TrimSpace(cells[3]) == "" {
			t.Fatal(owner)
		}

		owners = append(owners, owner)
	}

	privileged := []string{
		"modules/kernel",
		"modules/boot/loader",
		"modules/boot",
		"tools/transpile",
		"os/boot/platform",
		"os/etc/policy.json",
		"os/etc/profile.toml",
	}

	for _, owner := range privileged {
		if !slices.Contains(owners, owner) {
			t.Fatal(owner)
		}
	}
}

func Test_f01_every_built_service_crosses_components_only_through_catalog_contracts(t *testing.T) {
	admission := admitting(t)

	folders, err := os.ReadDir("../..")

	if err != nil {
		t.Fatal(err)
	}

	var admitted []string

	for _, folder := range folders {
		base := filepath.Join("../..", folder.Name())

		if _, missing := os.Stat(filepath.Join(base, "manifest.toml")); missing != nil {
			continue
		}

		artifact, _ := os.ReadFile(filepath.Join(base, "build/artifact.wasm"))
		stage, refused := admission.Inspect(artifact)
		test.Expect(t, refused, "ok")

		admitted = append(admitted, stage.Manifest.Name)
	}

	slices.Sort(admitted)

	want := []string{
		"display-manager",
		"display-server",
		"fs",
		"journal",
		"pkgm",
		"reset",
		"supervisor",
		"terminal",
	}

	if !slices.Equal(admitted, want) {
		t.Fatal(admitted)
	}
}

func Test_f03_the_journal_built_by_cargo_and_by_componentize_js_is_admitted_alike(t *testing.T) {
	admission := admitting(t)

	var manifests []loader.Manifest

	for _, path := range []string{"modules/journal/build/artifact.wasm", "docs/examples/journal/ts/build/artifact.wasm"} {
		artifact, _ := os.ReadFile(filepath.Join(root, path))
		stage, refused := admission.Inspect(artifact)
		test.Expect(t, refused, "ok")

		manifests = append(manifests, stage.Manifest)
	}

	first, second := manifests[0], manifests[1]

	if first.ImagePin == second.ImagePin {
		t.Fatal(first.ImagePin)
	}

	first.ImagePin, second.ImagePin = "", ""

	if !reflect.DeepEqual(first, second) {
		t.Fatal(first, second)
	}
}
