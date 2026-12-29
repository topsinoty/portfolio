package loader_test

import (
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"topsinoty.com/modules/boot/loader"
)

func windowed(t *testing.T, loading *assembly) (desk, app string) {
	t.Helper()
	loading.stage(t, spec{name: "desk", exports: []string{"D"}, threads: 1})
	loading.stage(t, spec{name: "app", exports: []string{"Application"}, threads: 4})
	loading.stage(t, spec{name: "program", exports: []string{"Program"}, threads: 3})

	_, desk = loading.require(t, "D")

	return desk, loading.open(t, desk)
}

func (loading *assembly) launch(t *testing.T, caller string) string {
	t.Helper()

	launched, err := loading.ask(t, caller, "Launch", fields{"program": "program"})
	test.Expect(t, err, "ok")

	return launched.Process
}

func (loading *assembly) open(t *testing.T, caller string) string {
	t.Helper()

	opened, err := loading.ask(t, caller, "Open", fields{"application": "app"})
	test.Expect(t, err, "ok")

	return opened.Process
}

func Test_s05_d01_a_launched_program_runs_after_launch_returns_and_its_result_is_sent_once(t *testing.T) {
	loading := assembled(t)
	_, app := windowed(t, loading)
	loading.result = "malformed"
	process := loading.launch(t, app)
	loading.result = `{"ok":{}}`

	if loading.applyChanges(t, 1) || len(loading.finishes()) > 0 {
		t.Fatal(loading.kernel.Entered)
	}

	loading.run(t)

	want := []string{`{"process":"` + process + `","outcome":"FAILED"}`}

	if !loading.applyChanges(t, 1) || !slices.Equal(loading.finishes(), want) {
		t.Fatal(loading.kernel.Entered)
	}

	if loading.applyChanges(t, 1) || len(loading.finishes()) != 1 {
		t.Fatal(loading.kernel.Entered)
	}

	test.Expect(t, loading.tell(t, app, "Launch", fields{"program": "absent"}), "MISSING")
}

func Test_d01_cancel_stops_only_a_launched_program_that_still_runs(t *testing.T) {
	loading := assembled(t)
	desk, app := windowed(t, loading)
	test.Expect(t, loading.tell(t, app, "Cancel", fields{"process": desk}), "MISSING")

	process := loading.launch(t, app)
	test.Expect(t, loading.tell(t, desk, "Cancel", fields{"process": process}), "MISSING")
	test.Expect(t, loading.tell(t, app, "Cancel", fields{"process": process}), "ok")

	ended, err := loading.kernel.Wait(process)
	test.Expect(t, err, "ok")

	if ended.End != loader.Killed {
		t.Fatal(ended)
	}

	test.Expect(t, loading.tell(t, app, "Cancel", fields{"process": process}), "MISSING")

	for range 2 {
		loading.applyChanges(t, 1)
	}

	reports := loading.TakeReports()

	if len(loading.finishes()) != 1 || len(reports) != 1 || reports[0].Faulted || len(loading.TakeReports()) > 0 {
		t.Fatal(loading.kernel.Entered, reports)
	}
}

func Test_d05_a_call_that_ended_just_before_the_stop_is_not_unfinished_work(t *testing.T) {
	loading := assembled(t)
	desk, app := windowed(t, loading)
	test.Expect(t, loading.tell(t, desk, "Show", fields{"process": app}), "ok")
	loading.run(t)
	test.Expect(t, loading.tell(t, desk, "Cancel", fields{"process": app}), "ok")
	loading.applyChanges(t, 1)

	if reports := loading.TakeReports(); len(reports) > 0 {
		t.Fatal(reports)
	}
}

func Test_l06_s13_a_failed_open_leaves_nothing_behind(t *testing.T) {
	loading := assembled(t)
	desk, _ := windowed(t, loading)
	before := loading.kernel.Inventory()
	loading.kernel.Full = true

	test.Expect(t, loading.tell(t, desk, "Open", fields{"application": "app"}), "EXHAUSTED")

	if after := loading.kernel.Inventory(); after != before {
		t.Fatal(before, after)
	}
}

func Test_l07_s13_a_drain_ends_applications_and_launched_programs(t *testing.T) {
	loading := assembled(t)
	_, app := windowed(t, loading)
	loading.launch(t, app)
	test.Expect(t, loading.StopAll(), "ok")

	if alive := loading.kernel.Inventory().Alive; alive != 0 {
		t.Fatal(alive)
	}
}

func Test_s05_a_result_for_a_program_that_launched_another_is_dropped(t *testing.T) {
	loading := assembled(t)
	_, app := windowed(t, loading)
	first := loading.launch(t, app)
	second := loading.launch(t, first)
	test.Expect(t, loading.tell(t, first, "Cancel", fields{"process": second}), "ok")

	sent := len(loading.kernel.Entered)
	loading.applyChanges(t, 1)

	if len(loading.kernel.Entered) != sent {
		t.Fatal(loading.kernel.Entered[sent:])
	}
}

func Test_l10_an_open_application_waits_when_a_provider_it_requires_ends(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.stage(t, spec{name: "desk", exports: []string{"D"}, threads: 1})

	loading.stage(t, spec{
		name:    "app",
		imports: []imported{{service: "A"}},
		exports: []string{"Application"},
		threads: 1,
	})

	_, desk := loading.require(t, "D")
	app := loading.open(t, desk)
	_, provider := loading.require(t, "A")
	test.Expect(t, loading.kernel.Crash(provider), "ok")
	loading.applyChanges(t, 1)

	if !loading.kernel.Suspended(app) {
		t.Fatal("not suspended")
	}
}
