package boot_test

import (
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
)

func (system *machine) alive(name string) []string {
	var alive []string

	for module, found := range system.names {
		if found == name {
			alive = append(alive, system.Alive(module)...)
		}
	}

	return alive
}

func Test_l10_s09_a_role_required_in_the_turn_its_provider_was_killed_starts_a_new_provider(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	killed := system.alive("journal")[0]
	role := release(t, journalRole).Contract

	kill := asking(processRole, "Kill", string(values.Encode(map[string]string{"process": killed})))
	require := asking(loaderRole, "Require", string(values.Encode(map[string]any{"role": role})))
	typed(t, controller, app, kill+" "+require)

	if alive := system.alive("journal"); len(alive) != 1 || alive[0] == killed {
		t.Fatal(alive, killed, system.Answers)
	}
}

func Test_b05_b06_a_module_that_ends_before_it_is_ready_fails_the_start_at_once(t *testing.T) {
	plans := map[string]core.Plan{
		"required role": seeded(t, artifact(t, []imported{}, 0)),
		"provider of a required role": seeded(
			t,
			artifact(t, []imported{{service: journalRole}}, 0),
			packed(t, "journal", journalRole, nil, 0),
		),
	}

	for name, requested := range plans {
		controller, system := powered("crash")
		_, err := controller.Start(desktopSettings(t), requested)
		test.Expect(t, err, "FAILED")

		if system.Clock > 100 {
			t.Fatal(name, system.Clock)
		}

		started(t, controller, desktopSettings(t), emptyPlan())
	}
}

func Test_d05_a_fault_the_journal_refuses_is_recorded_once_when_it_accepts_again(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	system.refusing = true
	typed(t, controller, app, "crash")

	system.refusing = false
	system.Entered = nil
	advanced(t, controller)

	if got := system.reports(t); !slices.Equal(got, []string{"app faulted and was stopped"}) {
		t.Fatal(got)
	}
}

func Test_d05_faults_are_given_up_once_the_journal_has_refused_them_long_enough(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	system.refusing = true
	typed(t, controller, app, "crash")

	for range 5 {
		advanced(t, controller)
	}

	system.refusing = false
	system.Entered = nil
	advanced(t, controller)

	if got := system.reports(t); len(got) > 0 {
		t.Fatal(got)
	}
}

func Test_l10_d05_a_crashed_service_is_reported_once_and_a_crashed_journal_is_not_restarted_for_it(t *testing.T) {
	controller, system := acted(t)
	_, err := controller.Deliver("crash", []byte("{}"))
	test.Expect(t, err, "UNKNOWN")
	advanced(t, controller)

	if got := system.reports(t); !slices.Equal(got, []string{"desk faulted and was stopped"}) {
		t.Fatal(got)
	}

	system.crashing = true
	app := opened(t, controller)
	typed(t, controller, app, "crash")

	domains := len(system.Spawned)
	advanced(t, controller)

	if len(system.Spawned) != domains || len(system.alive("journal")) > 0 {
		t.Fatal(len(system.Spawned), domains)
	}
}
