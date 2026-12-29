package boot_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

const transition = 5000

func Test_b07_shutdown_lets_admitted_work_end_and_starts_nothing_new(t *testing.T) {
	controller, stage, epoch := operating(t)
	app := opened(t, controller)
	domains := stage.domains

	_, err := controller.Deliver("Input", values.Encode(map[string]any{
		"process": app,
		"text":    "work " + launching(),
		"entered": true,
	}))

	test.Expect(t, err, "ok")

	stage.released = []string{"work"}
	stage.answers = nil
	test.Expect(t, controller.Shutdown(epoch), "ok")

	if want := []string{`{"err":{"rejected":{"reason":"CLOSED"}}}`}; !slices.Equal(stage.answers, want) {
		t.Fatal(stage.answers)
	}

	if len(stage.discarded) != domains || stage.domains != domains || len(stage.reports(t)) > 0 {
		t.Fatal(stage.discarded, stage.domains, stage.reports(t))
	}
}

func Test_b07_d05_shutdown_ends_work_that_never_finishes_within_the_bound_and_reports_it_once(t *testing.T) {
	controller, stage, epoch := operating(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))

	begun := stage.clock
	test.Expect(t, controller.Shutdown(epoch), "ok")

	if took := stage.clock - begun; took < transition || took > transition+500 {
		t.Fatal(took)
	}

	if len(stage.discarded) != stage.domains {
		t.Fatal(stage.discarded, stage.domains)
	}

	if got := stage.reports(t); !slices.Equal(got, []string{"tool was stopped before it ended"}) {
		t.Fatal(got)
	}
}

func Test_b06_b07_an_application_that_cannot_be_cleaned_up_quarantines_the_environment(t *testing.T) {
	controller, stage, epoch := operating(t)
	stage.stuck = stage.domain(opened(t, controller))

	test.Expect(t, controller.Shutdown(epoch), "BUSY")

	_, err := controller.Start(desktopSettings(t), emptyPlan())
	test.Expect(t, err, "DENIED")
}
