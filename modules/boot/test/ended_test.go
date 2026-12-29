package boot_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func (stage *actors) alive(name string) []string {
	epoch, _ := stage.service.Kernel.Epoch()

	var found []string

	for id, process := range epoch.Processes {
		if process.End == nil && stage.acting[process.Domain] == name {
			found = append(found, id)
		}
	}

	return found
}

func Test_l10_s09_a_role_required_in_the_turn_its_provider_was_killed_starts_a_new_provider(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	killed := stage.alive("journal")[0]
	role := release(t, journalRole).Contract

	typed(t, controller, app, "Kill:"+string(values.Encode(map[string]string{"process": killed}))+
		" Require:"+string(values.Encode(map[string]any{"role": role})))

	if alive := stage.alive("journal"); len(alive) != 1 || alive[0] == killed {
		t.Fatal(alive, killed, stage.answers)
	}
}

func Test_b05_b06_a_module_that_ends_before_it_is_ready_fails_the_start_at_once(t *testing.T) {
	plans := map[string]boot.Plan{
		"required role": seeded(t, artifact(t, []imported{}, 0)),
		"provider of a required role": seeded(
			t,
			artifact(t, []imported{{service: journalRole}}, 0),
			packed(t, "journal", journalRole, nil, 0),
		),
	}

	for name, requested := range plans {
		platform := &fake{traps: []scriptedTrap{{}}}
		controller := boot.New(platform.system())
		_, err := controller.Start(desktopSettings(t), requested)
		test.Expect(t, err, "FAILED")

		if platform.clock > 100 {
			t.Fatal(name, platform.clock)
		}

		started(t, controller, desktopSettings(t), emptyPlan())
	}
}

func Test_d05_a_fault_the_journal_refuses_is_recorded_once_when_it_accepts_again(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	stage.refusing = true
	typed(t, controller, app, "crash")

	stage.refusing = false
	stage.handled = nil
	advanced(t, controller)

	if got := stage.reports(t); !slices.Equal(got, []string{"app faulted and was stopped"}) {
		t.Fatal(got)
	}
}

func Test_d05_faults_are_given_up_once_the_journal_has_refused_them_long_enough(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	stage.refusing = true
	typed(t, controller, app, "crash")

	for range 5 {
		advanced(t, controller)
	}

	stage.refusing = false
	stage.handled = nil
	advanced(t, controller)

	if got := stage.reports(t); len(got) > 0 {
		t.Fatal(got)
	}
}

func Test_l10_d05_a_crashed_service_is_reported_once_and_a_crashed_journal_is_not_restarted_for_it(t *testing.T) {
	controller, stage := acted(t)
	_, err := controller.Deliver("crash", []byte("{}"))
	test.Expect(t, err, "UNKNOWN")
	advanced(t, controller)

	if got := stage.reports(t); !slices.Equal(got, []string{"desk faulted and was stopped"}) {
		t.Fatal(got)
	}

	stage.crashing = true
	app := opened(t, controller)
	typed(t, controller, app, "crash")

	domains := stage.domains
	advanced(t, controller)

	if stage.domains != domains || len(stage.alive("journal")) > 0 {
		t.Fatal(stage.domains, domains)
	}
}
