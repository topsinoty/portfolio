package core_test

import (
	"slices"
	"strconv"
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/display-manager/core"
)

type system struct {
	log       []string
	committed core.Desk
	saves     int
	refused   error
	lands     bool
	started   int
	running   map[string]string
	replacing *core.Desk
	stuck     error
	damaged   error
}

type session struct{ *system }

type applications struct{ *system }

type journal struct{ *system }

func (system journal) RecordUnopened(window core.Window, refusal error) error {
	system.log = append(system.log, "Record "+window.Key+" "+refusal.Error())

	return nil
}

func (system session) Restore() (core.Desk, error) {
	system.log = append(system.log, "Restore")
	restored := system.committed
	restored.Windows = slices.Clone(restored.Windows)

	for at := range restored.Windows {
		restored.Windows[at].Process = ""
	}

	return restored, system.damaged
}

func (system session) Save(desk core.Desk) (string, error) {
	system.log = append(system.log, "Save")

	if system.replacing != nil {
		system.replace(*system.replacing)
		system.replacing = nil
	}

	if desk.Revision != "" && desk.Revision != system.committed.Revision {
		return "", values.Conflict
	}

	if system.refused != nil && !system.lands {
		return "", system.refused
	}

	system.replace(desk)

	return system.committed.Revision, system.refused
}

func (system *system) replace(desk core.Desk) {
	system.saves++
	desk.Revision = "r" + strconv.Itoa(system.saves)
	desk.Windows = slices.Clone(desk.Windows)
	system.committed = desk
}

func (system applications) Open(application string) (string, error) {
	system.log = append(system.log, "Open "+application)

	if application == "gone" {
		return "", values.Missing
	}

	system.started++
	process := "p" + strconv.Itoa(system.started)
	system.running[process] = ""

	return process, nil
}

func (system applications) Show(process string) error {
	system.log = append(system.log, "Show "+process)

	return nil
}

func (system applications) Input(process, text string, _ bool) error {
	system.log = append(system.log, "Input "+process)

	if _, running := system.running[process]; !running {
		return values.Missing
	}

	if system.stuck != nil {
		return system.stuck
	}

	system.running[process] += text

	return nil
}

func (system applications) Cancel(process string) error {
	system.log = append(system.log, "Cancel "+process)

	if _, running := system.running[process]; !running {
		return values.Missing
	}

	if system.stuck != nil {
		return system.stuck
	}

	delete(system.running, process)

	return nil
}

func (system *system) logged(t *testing.T, want ...string) {
	t.Helper()

	if !slices.Equal(system.log, want) {
		t.Fatalf("got %s, want %s", strings.Join(system.log, ", "), strings.Join(want, ", "))
	}

	system.log = nil
}

func (system *system) holds(t *testing.T, want ...string) {
	t.Helper()

	var got []string

	for _, window := range system.committed.Windows {
		got = append(got, window.Key+":"+window.Process)
	}

	if !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func closed(windows ...core.Window) (*core.Manager, *system) {
	system := &system{running: map[string]string{}}

	if len(windows) > 0 {
		system.replace(core.Desk{Windows: windows})
	}

	return core.New(session{system}, applications{system}, journal{system}), system
}

func opened(t *testing.T, windows ...core.Window) (*core.Manager, *system) {
	t.Helper()

	manager, system := closed(windows...)
	test.Expect(t, manager.OpenDesktop(), "ok")
	system.log = nil

	return manager, system
}

func window(key string) core.Window {
	return core.Window{
		Key:         key,
		Application: "demo",
		Width:       10,
		Height:      10,
	}
}
