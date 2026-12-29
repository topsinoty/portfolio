package core_test

import (
	"maps"
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/pkgm/core"
)

type system struct {
	installed map[string][]byte
	manifests map[string]core.Verified[string]
	active    map[string]bool
	staged    map[string]bool
	refused   map[string]error
	lands     bool
	steps     []string
}

func (system *system) take(step string) error {
	system.steps = append(system.steps, step)

	return system.refused[step]
}

func (system *system) Authorize(operation string) error {
	return system.take("Authorize " + operation)
}

func (system *system) Installed() ([]string, error) {
	return slices.Sorted(maps.Keys(system.installed)), system.take("Installed")
}

func (system *system) Artifact(module string) ([]byte, error) {
	if err := system.take("Artifact"); err != nil {
		return nil, err
	}

	artifact, retained := system.installed[module]

	if !retained {
		return nil, values.Missing
	}

	return artifact, nil
}

func (system *system) Retain(module string, artifact []byte) error {
	err := system.take("Retain")

	if err == nil || system.lands {
		system.installed[module] = artifact
	}

	return err
}

func (system *system) Release(module string) error {
	err := system.take("Release")

	if err == nil || system.lands {
		delete(system.installed, module)
	}

	return err
}

func (system *system) Inspect(artifact []byte) (core.Verified[string], error) {
	verified, valid := system.manifests[string(artifact)]

	if err := system.take("Inspect"); err != nil {
		return verified, err
	}

	if !valid {
		return verified, values.Invalid
	}

	return verified, nil
}

func (system *system) Stage(artifact []byte) (string, error) {
	verified, valid := system.manifests[string(artifact)]

	if err := system.take("Stage"); err != nil {
		return "", err
	}

	if !valid {
		return "", values.Invalid
	}

	system.staged[verified.Module] = true

	return verified.Module, nil
}

func (system *system) Unstage(module string) error {
	if err := system.take("Unstage"); err != nil {
		return err
	}

	if system.active[module] {
		return values.Busy
	}

	if !system.staged[module] {
		return values.Missing
	}

	delete(system.staged, module)

	return nil
}

func (system *system) Activate(module string) (string, error) {
	if err := system.take("Activate"); err != nil {
		return "", err
	}

	system.active[module] = true

	return "instance of " + module, nil
}

func (system *system) stepsOf(operation func()) []string {
	system.steps = nil

	operation()

	return system.steps
}

func opened() (*core.Packages[string], *system) {
	system := &system{
		installed: map[string][]byte{},
		manifests: map[string]core.Verified[string]{
			"app bytes":   {Module: "app", Manifest: "app manifest"},
			"other bytes": {Module: "other", Manifest: "other manifest"},
		},
		active:  map[string]bool{},
		staged:  map[string]bool{},
		refused: map[string]error{},
	}

	return core.New(system, system, system), system
}

func install(t *testing.T, packages *core.Packages[string], artifact, want string) {
	t.Helper()

	module, err := packages.Install([]byte(artifact))
	test.Expect(t, err, "ok")

	if module != want {
		t.Fatalf("got %s, want %s", module, want)
	}
}

func lists(t *testing.T, packages *core.Packages[string], want ...string) {
	t.Helper()

	modules, err := packages.ListInstalled()
	test.Expect(t, err, "ok")

	if !slices.Equal(modules, want) {
		t.Fatalf("got %v, want %v", modules, want)
	}
}
