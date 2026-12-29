package core_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/pkgm/core"
)

func Test_s02_s03_each_operation_takes_its_steps_in_order(t *testing.T) {
	packages, system := opened()

	for _, asked := range []struct {
		operation func()
		steps     []string
	}{
		{
			func() { _, _ = packages.Install([]byte("app bytes")) },
			[]string{"Authorize Install", "Inspect", "Load", "Save"},
		},
		{func() { _, _ = packages.VerifyAndRetain([]byte("other bytes")) }, []string{"Inspect", "Load", "Save"}},
		{func() { _, _ = packages.ListInstalled() }, []string{"Authorize ListInstalled", "Load"}},
		{func() { _, _ = packages.Describe("app") }, []string{"Authorize Describe", "Load", "Inspect"}},
		{func() { _, _ = packages.Start("app") }, []string{"Authorize Start", "Load", "Stage", "Activate"}},
		{func() { _ = packages.Remove("other") }, []string{"Authorize Remove", "Load", "Unstage", "Save"}},
	} {
		if steps := system.stepsOf(asked.operation); !slices.Equal(steps, asked.steps) {
			t.Errorf("got %v, want %v", steps, asked.steps)
		}
	}
}

func Test_s04_a_denied_operation_reaches_neither_storage_nor_the_loader(t *testing.T) {
	packages, system := opened()

	for operation, call := range map[string]func() error{
		"Install":       func() error { _, err := packages.Install([]byte("app bytes")); return err },
		"ListInstalled": func() error { _, err := packages.ListInstalled(); return err },
		"Describe":      func() error { _, err := packages.Describe("app"); return err },
		"Start":         func() error { _, err := packages.Start("app"); return err },
		"Remove":        func() error { return packages.Remove("app") },
	} {
		system.refused["Authorize "+operation] = values.Denied

		steps := system.stepsOf(func() { test.Expect(t, call(), "DENIED") })

		if len(steps) != 1 {
			t.Error(operation, steps)
		}
	}
}

func Test_s02_only_verified_bytes_are_retained_and_the_same_bytes_once(t *testing.T) {
	packages, system := opened()

	steps := system.stepsOf(func() {
		_, err := packages.Install([]byte("damaged"))
		test.Expect(t, err, "INVALID")
	})

	if slices.Contains(steps, "Load") || slices.Contains(steps, "Save") {
		t.Fatal(steps)
	}

	install(t, packages, "app bytes", "app")

	steps = system.stepsOf(func() { install(t, packages, "app bytes", "app") })

	if slices.Contains(steps, "Save") {
		t.Fatal(steps)
	}

	lists(t, packages, "app")
}

func Test_s02_installing_again_replaces_retained_bytes_that_were_damaged(t *testing.T) {
	packages, system := opened()
	system.installed = core.Installed{"app": []byte("damaged")}

	_, err := packages.Describe("app")
	test.Expect(t, err, "INVALID")
	_, err = packages.Start("app")
	test.Expect(t, err, "INVALID")

	install(t, packages, "app bytes", "app")

	manifest, err := packages.Describe("app")
	test.Expect(t, err, "ok")

	if manifest != "app manifest" {
		t.Fatal(manifest)
	}
}

func Test_s02_each_operation_starts_from_what_another_process_stored(t *testing.T) {
	packages, system := opened()
	command := core.New(system, system, system)

	lists(t, packages)
	install(t, command, "other bytes", "other")
	install(t, packages, "app bytes", "app")
	lists(t, command, "app", "other")
	test.Expect(t, packages.Remove("other"), "ok")
	lists(t, command, "app")
}

func Test_s03_a_module_is_removed_only_while_no_instance_is_active(t *testing.T) {
	packages, system := opened()
	install(t, packages, "app bytes", "app")

	instance, err := packages.Start("app")
	test.Expect(t, err, "ok")

	if instance != "instance of app" {
		t.Fatal(instance)
	}

	test.Expect(t, packages.Remove("app"), "BUSY")
	lists(t, packages, "app")

	system.active["app"] = false
	test.Expect(t, packages.Remove("app"), "ok")
	lists(t, packages)

	if system.staged["app"] {
		t.Fatal(system.staged)
	}
}

func Test_s03_v02_bytes_retained_for_another_module_are_neither_described_nor_activated(t *testing.T) {
	packages, system := opened()
	system.installed = core.Installed{"app": []byte("other bytes")}

	_, err := packages.Describe("app")
	test.Expect(t, err, "INVALID")
	_, err = packages.Start("app")
	test.Expect(t, err, "INVALID")

	if len(system.active) > 0 {
		t.Fatal(system.active)
	}
}
