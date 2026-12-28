package main

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/boot/loader"
)

const root = "../.."

func Test_f05_v01_the_trusted_base_lists_each_privilege_owner_and_enforcement_and_every_owner_exists(t *testing.T) {
	text, failure := os.ReadFile(filepath.Join(root, "os/etc/trusted.toml"))
	if failure != nil {
		t.Fatal(failure)
	}
	var declared struct {
		Trusted []struct {
			Owner       string `toml:"owner"`
			Privilege   string `toml:"privilege"`
			Enforcement string `toml:"enforcement"`
		} `toml:"trusted"`
	}
	if failure := toml.Unmarshal(text, &declared); failure != nil || len(declared.Trusted) < 5 {
		t.Fatal(failure, declared)
	}
	var owners []string
	for _, entry := range declared.Trusted {
		if _, missing := os.Stat(filepath.Join(root, entry.Owner)); missing != nil || entry.Privilege == "" || entry.Enforcement == "" {
			t.Fatal(entry.Owner)
		}
		owners = append(owners, entry.Owner)
	}
	privileged := []string{"modules/boot/kernel", "modules/boot/loader", "modules/boot", "modules/transpile", "os/boot/platform", "os/etc/policy.toml", "os/etc/profile.toml"}
	for _, owner := range privileged {
		if !slices.Contains(owners, owner) {
			t.Fatal(owner)
		}
	}
	var profile map[string]any
	if failure := toml.Unmarshal(profileSource, &profile); failure != nil {
		t.Fatal(failure)
	}
	for _, section := range []string{"limits", "capacity", "clock", "security"} {
		if _, found := profile[section]; !found {
			t.Fatal(section)
		}
	}
}

func Test_f01_every_built_service_crosses_components_only_through_catalog_contracts(t *testing.T) {
	boot := trusted(t, policySource)
	folders, failure := os.ReadDir("..")
	if failure != nil {
		t.Fatal(failure)
	}
	var admitted []string
	for _, folder := range folders {
		base := filepath.Join("..", folder.Name())
		if _, missing := os.Stat(filepath.Join(base, "manifest.toml")); missing != nil {
			continue
		}
		artifact, _ := os.ReadFile(filepath.Join(base, "build/artifact.wasm"))
		_, manifest, _, refused := boot.loader.Inspect(artifact)
		expect(t, refused, "ok")
		admitted = append(admitted, manifest.Name)
	}
	slices.Sort(admitted)
	want := []string{"authorization", "catalog", "display", "display-manager", "files", "packages", "programs", "session", "system"}
	if !slices.Equal(admitted, want) {
		t.Fatal(admitted)
	}
}

func Test_f03_the_journal_built_by_cargo_and_by_componentize_js_is_admitted_alike(t *testing.T) {
	boot := trusted(t, policySource)
	var manifests []loader.Manifest
	for _, path := range []string{"modules/system/build/artifact.wasm", "docs/examples/journal/ts/build/artifact.wasm"} {
		artifact, _ := os.ReadFile(filepath.Join(root, path))
		_, manifest, _, refused := boot.loader.Inspect(artifact)
		expect(t, refused, "ok")
		manifests = append(manifests, manifest)
	}
	first, second := manifests[0], manifests[1]
	if first.ImagePin == second.ImagePin {
		t.Fatal(first.ImagePin)
	}
	if len(second.Exports) != 1 || second.Exports[0].Service != "os.journal#Journal" {
		t.Fatal(second.Exports)
	}
	declared := first.Profile == second.Profile && slices.Contains(first.Exports, second.Exports[0])
	for _, need := range second.Needs {
		declared = declared && slices.Contains(first.Needs, need)
	}
	for _, found := range second.Imports {
		declared = declared && slices.Contains(first.Imports, found)
	}
	if !declared {
		t.Fatal(first, second)
	}
}
