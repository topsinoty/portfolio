package boot_test

import (
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
)

const (
	appStopped   = "app was stopped before it ended"
	toolStopped  = "tool was stopped before it ended"
	filesStopped = "files was stopped before it ended"
)

func Test_d05_a_program_that_ends_with_its_caller_before_it_answered_is_reported_once(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, running("hang"))

	if len(system.alive("tool")) != 1 || len(system.reports(t)) > 0 {
		t.Fatal(system.reports(t))
	}

	deliver(t, controller, "Cancel", map[string]string{"process": app})
	advanced(t, controller)

	if got := system.reports(t); !slices.Equal(got, []string{appStopped, toolStopped}) || len(system.alive("tool")) > 0 {
		t.Fatal(got)
	}
}

func Test_s05_d05_a_program_that_answered_its_call_ends_without_a_report(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, running())

	if got := system.reports(t); len(got) > 0 || len(system.alive("tool")) > 0 || !slices.Contains(system.Answers, `{"ok":{"code":7}}`) {
		t.Fatal(got, system.Answers)
	}
}

func Test_d05_a_launched_program_that_crashes_while_its_launcher_is_busy_is_reported_once(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("crash"))
	typed(t, controller, app, "hold")
	advanced(t, controller)

	system.Released = []string{"hold"}
	advanced(t, controller)

	if got := system.reports(t); !slices.Equal(got, []string{"tool faulted and was stopped"}) || system.finishes() != 1 {
		t.Fatal(got, system.Entered)
	}
}

func Test_b07_d05_shutdown_reports_a_called_program_and_a_service_that_still_worked_once_each(t *testing.T) {
	cases := map[string]string{
		toolStopped:  running("hang"),
		filesStopped: asking(filesRole, "Read", "{}"),
	}

	for want, work := range cases {
		controller, system, epoch := operating(t)
		typed(t, controller, opened(t, controller), work)
		test.Expect(t, controller.Shutdown(epoch), "ok")

		if got := system.reports(t); !slices.Equal(got, []string{appStopped, want}) || len(system.Left) > 0 {
			t.Error(got, system.Left)
		}
	}
}

func Test_b07_d05_a_shutdown_that_cannot_record_still_ends_everything(t *testing.T) {
	controller, system, epoch := operating(t)
	typed(t, controller, opened(t, controller), "hang")

	system.refusing = true
	test.Expect(t, controller.Shutdown(epoch), "ok")

	if len(system.Left) > 0 {
		t.Fatal(system.Left)
	}
}

func Test_b07_shutdown_stops_consumers_before_the_services_they_require(t *testing.T) {
	controller, system, epoch := operating(t)
	typed(t, controller, opened(t, controller), "idle")

	journal := system.alive("journal")[0]
	files := system.alive("files")[0]
	desk := system.alive("desk")[0]

	system.Released = []string{"idle"}
	test.Expect(t, controller.Shutdown(epoch), "ok")

	if len(system.Stopped) != 4 || !slices.Equal(system.Stopped[1:], []string{desk, files, journal}) {
		t.Fatal(system.Stopped, desk, files, journal)
	}

	_, err := controller.Deliver("Focus", values.Encode(struct{}{}))
	test.Expect(t, err, "CLOSED")
}
