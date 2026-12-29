package boot_test

import (
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
)

const missing = `{"err":{"rejected":{"reason":"MISSING"}}}`

func Test_s13_an_application_opens_by_name_in_a_process_of_its_own_and_is_sent_nothing_yet(t *testing.T) {
	controller, system := acted(t)

	for name, want := range map[string]string{"absent": "MISSING", "tool": "MISSING", "twin": "CONFLICT"} {
		before := len(system.Spawned)
		_, err := controller.Deliver("Open", values.Encode(map[string]string{"application": name}))
		test.Expect(t, err, want)

		if len(system.Spawned) != before {
			t.Fatal(name, len(system.Spawned))
		}
	}

	first := opened(t, controller)
	second := opened(t, controller)
	advanced(t, controller)

	if first == second || len(system.received(first, "Show")) > 0 {
		t.Fatal(first, second, system.Entered)
	}

	deliver(t, controller, "Show", map[string]string{"process": first})
	advanced(t, controller)

	if !slices.Equal(system.received(first, "Show"), []string{"{}"}) || len(system.received(second, "Show")) > 0 {
		t.Fatal(system.Entered)
	}
}

func Test_s13_a_hung_application_holds_no_input_to_another_and_refuses_more_than_it_can_queue(t *testing.T) {
	controller, system := acted(t)
	hung := opened(t, controller)
	other := opened(t, controller)
	typed(t, controller, hung, "hang")

	system.Released = []string{"hello"}
	typed(t, controller, other, "hello")

	want := []string{`{"text":"hello","entered":true}`}

	if !slices.Equal(system.received(other, "Input"), want) || system.Ended(hung) {
		t.Fatal(system.Entered)
	}

	_, err := controller.Deliver("Show", values.Encode(map[string]string{"process": hung}))
	test.Expect(t, err, "EXHAUSTED")
}

func Test_s13_only_the_process_that_opened_an_application_or_launched_a_program_reaches_it(t *testing.T) {
	controller, system := acted(t)
	stranger := opened(t, controller)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	tool := system.launched(t)

	for _, target := range []string{app, tool, stranger} {
		for _, operation := range []string{"Show", "Input", "Cancel"} {
			typed(t, controller, stranger, asking(loaderRole, operation, string(values.Encode(map[string]string{"process": target}))))

			if got := system.Answers[len(system.Answers)-1]; got != missing {
				t.Fatal(operation, got)
			}
		}
	}

	for _, operation := range []string{"Show", "Input", "Cancel"} {
		_, err := controller.Deliver(operation, values.Encode(map[string]string{"process": tool}))
		test.Expect(t, err, "MISSING")
	}

	typed(t, controller, app, asking(loaderRole, "Show", string(values.Encode(map[string]string{"process": tool}))))

	if got := system.Answers[len(system.Answers)-1]; got != missing || system.Ended(app) || system.Ended(tool) {
		t.Fatal(got)
	}

	deliver(t, controller, "Cancel", map[string]string{"process": app})
	_, err := controller.Deliver("Show", values.Encode(map[string]string{"process": app}))
	test.Expect(t, err, "MISSING")
}

func Test_s05_a_result_reaches_only_the_application_that_launched_it_and_only_once(t *testing.T) {
	controller, system := acted(t)
	opened(t, controller)

	app := opened(t, controller)
	typed(t, controller, app, launching())
	tool := system.launched(t)
	advanced(t, controller)

	want := []string{`{"process":"` + tool + `","code":7}`}

	if !slices.Equal(system.received(app, "Finish"), want) || system.finishes() != 1 || !system.Ended(tool) {
		t.Fatal(system.Entered)
	}

	deliver(t, controller, "Launch", map[string]any{"program": "tool", "arguments": []string{}})
	advanced(t, controller)

	if system.finishes() != 1 || system.Untaken() > 0 || len(system.reports(t)) > 0 {
		t.Fatal(system.Entered, system.Untaken())
	}
}

func Test_s05_a_result_waits_for_a_launcher_that_is_busy(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	typed(t, controller, app, "hold")

	system.Released = []string{"hang"}
	advanced(t, controller)

	if system.finishes() > 0 {
		t.Fatal(system.Entered)
	}

	system.Released = []string{"hang", "hold"}
	advanced(t, controller)

	if len(system.received(app, "Finish")) != 1 || system.finishes() != 1 {
		t.Fatal(system.Entered)
	}
}

func Test_s05_d05_a_cancelled_program_is_reported_to_its_launcher_and_to_the_journal_once(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	tool := system.launched(t)
	typed(t, controller, app, asking(loaderRole, "Cancel", string(values.Encode(map[string]string{"process": tool}))))

	want := []string{`{"process":"` + tool + `","outcome":"UNKNOWN"}`}

	if !system.Ended(tool) || !slices.Equal(system.received(app, "Finish"), want) {
		t.Fatal(system.Entered)
	}

	if got := system.reports(t); !slices.Equal(got, []string{"tool was stopped before it ended"}) {
		t.Fatal(got)
	}
}

func Test_s13_d05_closing_an_application_ends_the_whole_chain_it_launched(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching(launching("hang"), "hang"))
	last := system.launched(t)

	if system.Ended(last) {
		t.Fatal(last)
	}

	deliver(t, controller, "Cancel", map[string]string{"process": app})
	advanced(t, controller)

	if !system.Ended(app) || !system.Ended(last) || system.finishes() > 0 || system.Untaken() > 0 {
		t.Fatal(system.Entered, system.Untaken())
	}

	stopped := "tool was stopped before it ended"

	if got := system.reports(t); !slices.Equal(got, []string{stopped, stopped}) {
		t.Fatal(got)
	}
}

func Test_s13_d05_a_program_that_returns_ends_the_program_it_launched(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching(launching("hang")))
	last := system.launched(t)

	if got := system.reports(t); !slices.Equal(got, []string{"tool was stopped before it ended"}) ||
		!system.Ended(last) || system.finishes() != 1 || system.Untaken() > 0 {
		t.Fatal(got, system.Entered)
	}
}

func Test_s13_d05_a_crashed_application_ends_what_it_launched_and_each_is_reported_once(t *testing.T) {
	controller, system := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	tool := system.launched(t)
	typed(t, controller, app, "crash")

	want := []string{"app faulted and was stopped", "tool was stopped before it ended"}

	if got := system.reports(t); !slices.Equal(got, want) || !system.Ended(tool) || system.Untaken() > 0 {
		t.Fatal(got, system.Untaken())
	}
}

func Test_d05_closing_an_idle_application_is_silent_and_a_hung_one_is_reported_once(t *testing.T) {
	controller, system := acted(t)
	system.Released = []string{"hello"}
	idle := opened(t, controller)
	typed(t, controller, idle, "hello")
	deliver(t, controller, "Cancel", map[string]string{"process": idle})
	advanced(t, controller)

	if got := system.reports(t); len(got) > 0 || !system.Ended(idle) {
		t.Fatal(got)
	}

	hung := opened(t, controller)
	typed(t, controller, hung, "hang")
	deliver(t, controller, "Cancel", map[string]string{"process": hung})
	advanced(t, controller)

	if got := system.reports(t); !slices.Equal(got, []string{"app was stopped before it ended"}) ||
		!system.Ended(hung) || system.Untaken() > 0 {
		t.Fatal(got, system.Untaken())
	}
}

func Test_b08_deliver_hands_every_operation_but_open_desktop_to_the_display_manager(t *testing.T) {
	controller, system := acted(t)
	before := len(system.Entered)
	_, err := controller.Deliver("OpenDesktop", []byte("{}"))
	test.Expect(t, err, "INVALID")

	if len(system.Entered) != before {
		t.Fatal(system.Entered[before:])
	}

	_, err = controller.Deliver("Finish", []byte("{}"))
	test.Expect(t, err, "ok")

	if system.finishes() != 1 {
		t.Fatal(system.Entered)
	}
}
