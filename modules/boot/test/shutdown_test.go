package boot_test

import (
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
)

const transition = 5000

func Test_b07_shutdown_lets_admitted_work_end_and_starts_nothing_new(t *testing.T) {
	controller, system, epoch := operating(t)
	app := opened(t, controller)
	spawned := len(system.Spawned)

	_, err := controller.Deliver("Input", values.Encode(map[string]any{
		"process": app,
		"text":    "work " + launching(),
		"entered": true,
	}))

	test.Expect(t, err, "ok")

	system.Released = []string{"work"}
	system.Answers = nil
	test.Expect(t, controller.Shutdown(epoch), "ok")

	if want := []string{`{"err":{"rejected":{"reason":"CLOSED"}}}`}; !slices.Equal(system.Answers, want) {
		t.Fatal(system.Answers)
	}

	if len(system.Left) > 0 || len(system.Spawned) != spawned || len(system.reports(t)) > 0 {
		t.Fatal(system.Left, system.Spawned, system.reports(t))
	}
}

func Test_b07_d05_shutdown_ends_work_that_never_finishes_within_the_bound_and_reports_it_once(t *testing.T) {
	controller, system, epoch := operating(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))

	begun := system.Clock
	test.Expect(t, controller.Shutdown(epoch), "ok")

	if took := system.Clock - begun; took < transition || took > transition+500 {
		t.Fatal(took)
	}

	if len(system.Left) > 0 {
		t.Fatal(system.Left)
	}

	if got := system.reports(t); !slices.Equal(got, []string{"tool was stopped before it ended"}) {
		t.Fatal(got)
	}
}

func Test_b06_b07_an_application_that_cannot_be_cleaned_up_quarantines_the_environment(t *testing.T) {
	controller, system, epoch := operating(t)
	system.Stuck = opened(t, controller)

	test.Expect(t, controller.Shutdown(epoch), "BUSY")

	_, err := controller.Start(desktopSettings(t), emptyPlan())
	test.Expect(t, err, "DENIED")
}
