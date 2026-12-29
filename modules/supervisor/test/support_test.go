package core_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/supervisor/core"
)

var files = values.Contract{Service: "os.files#Files", Version: "0.5.0", Pin: "sha256:files"}

type system struct {
	caller  core.Caller
	server  string
	state   values.State
	failing map[string]error
	calls   []string
	found   []core.Finding
}

func (system *system) asked(operation, subject string) error {
	system.calls = append(system.calls, operation+" "+subject)

	return system.failing[operation]
}

func (system *system) Caller() (core.Caller, error) {
	return system.caller, system.failing["Caller"]
}

func (system *system) State(process string) (values.State, error) {
	return system.state, system.asked("State", process)
}

func (system *system) Suspend(process string) error { return system.asked("Suspend", process) }

func (system *system) Kill(process string) error { return system.asked("Kill", process) }

func (system *system) ConfirmEnd(process string) (values.End, error) {
	return values.Killed, system.asked("ConfirmEnd", process)
}

func (system *system) Server(role values.Contract) (string, error) {
	return system.server, system.asked("Server", role.Service)
}

func (system *system) Start(role values.Contract) (string, error) {
	return "replacement", system.asked("Start", role.Service)
}

func (system *system) Record(finding core.Finding) error {
	system.found = append(system.found, finding)

	return system.asked("Record", finding.Target)
}

func opened() (*core.Supervisor, *system) {
	system := &system{
		caller:  core.Caller{Process: "p1"},
		server:  "p1",
		state:   values.Active,
		failing: map[string]error{},
	}

	return core.New(system, system, system), system
}

func watches(t *testing.T, supervisor *core.Supervisor, role *values.Contract) string {
	t.Helper()

	id, err := supervisor.Watch("p1", 10, role)
	test.Expect(t, err, "ok")

	return id
}

func expires(t *testing.T, supervisor *core.Supervisor, system *system, role *values.Contract) core.Finding {
	t.Helper()

	watches(t, supervisor, role)
	system.caller.Tick += 10
	test.Expect(t, supervisor.Investigate(), "ok")

	return system.found[len(system.found)-1]
}

func (system *system) count(call string) int {
	made := 0

	for _, found := range system.calls {
		if found == call {
			made++
		}
	}

	return made
}
