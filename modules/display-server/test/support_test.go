package core_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/display-server/core"
	"topsinoty.com/modules/libauthpol"
)

const policy = "allow = [" +
	"{ role = 'manager', target = 'os.session#Session', action = 'Save' }," +
	"{ role = 'manager', target = 'os.session#Session', action = 'Restore' }," +
	"{ role = 'application', target = 'os.display#Display', action = 'Draw' }," +
	"{ role = 'application', target = 'os.display#Display', action = 'Recall' }]"

type machine struct {
	calls        []string
	process      string
	role         string
	unidentified error
	stored       core.Session
	shown        core.Session
	unread       error
	unsaved      error
	lands        bool
	unkept       error
	unrestored   error
}

func (machine *machine) Caller() (core.Caller, error) {
	rules := libauthpol.Parse([]byte(policy))

	return core.Caller{
		Process: machine.process,
		Authorize: func(service, operation string) error {
			if rules.Allows([]string{machine.role}, service, operation) {
				return nil
			}

			return values.Denied
		},
	}, machine.unidentified
}

func (machine *machine) Load() (core.Session, error) {
	machine.calls = append(machine.calls, "load")

	return machine.stored, machine.unread
}

func (machine *machine) Save(session core.Session) error {
	machine.calls = append(machine.calls, "save")

	if machine.unsaved == nil || machine.lands {
		machine.stored = session
	}

	return machine.unsaved
}

func (machine *machine) Checkpoint() (string, error) {
	machine.calls = append(machine.calls, "checkpoint")

	return "files-1", machine.unkept
}

func (machine *machine) Restore(revision string) error {
	machine.calls = append(machine.calls, "restore "+revision)

	return machine.unrestored
}

func (machine *machine) Show(session core.Session) {
	machine.calls = append(machine.calls, "show")
	machine.shown = session
}

func (machine *machine) as(role, process string) {
	machine.role = role
	machine.process = process
}

func (machine *machine) called(t *testing.T, want ...string) {
	t.Helper()

	if !slices.Equal(machine.calls, want) {
		t.Fatalf("got %v, want %v", machine.calls, want)
	}

	machine.calls = nil
}

func started(machine *machine) *core.DisplayServer {
	return core.New(machine, machine, machine, machine)
}

func opened(t *testing.T) (*core.DisplayServer, *machine, string) {
	t.Helper()

	machine := &machine{role: "manager", process: "p1"}
	server := started(machine)
	revision, err := server.Save("", arranged("a", "b"), core.Serving{"pa": "a", "pb": "b"})
	test.Expect(t, err, "ok")
	machine.called(t, "checkpoint", "save", "show")

	return server, machine, revision
}

func arranged(keys ...string) core.Arrangement {
	var arrangement core.Arrangement

	for _, key := range keys {
		arrangement.Windows = append(arrangement.Windows, core.Window{Key: key, Application: "demo"})
		arrangement.Focused = &key
	}

	return arrangement
}

func recalls(t *testing.T, server *core.DisplayServer, want string) {
	t.Helper()

	held, found, err := server.Recall()
	test.Expect(t, err, "ok")

	if held.Text != want || found != (want != "") {
		t.Fatalf("got %q, want %q", held.Text, want)
	}
}
