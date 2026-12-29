package boot_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

const missing = `{"err":{"rejected":{"reason":"MISSING"}}}`

func Test_s13_an_application_opens_by_name_in_a_process_of_its_own_and_is_sent_nothing_yet(t *testing.T) {
	controller, stage := acted(t)

	for name, want := range map[string]string{"absent": "MISSING", "tool": "MISSING", "twin": "CONFLICT"} {
		before := stage.domains
		_, err := controller.Deliver("Open", values.Encode(map[string]string{"application": name}))
		test.Expect(t, err, want)

		if stage.domains != before {
			t.Fatal(name, stage.domains)
		}
	}

	first := opened(t, controller)
	second := opened(t, controller)
	advanced(t, controller)

	if stage.domain(first) == stage.domain(second) || len(stage.received(first, "Show")) > 0 {
		t.Fatal(first, second, stage.handled)
	}

	deliver(t, controller, "Show", map[string]string{"process": first})
	advanced(t, controller)

	if !slices.Equal(stage.received(first, "Show"), []string{"{}"}) || len(stage.received(second, "Show")) > 0 {
		t.Fatal(stage.handled)
	}
}

func Test_s13_a_hung_application_holds_no_input_to_another_and_refuses_more_than_it_can_queue(t *testing.T) {
	controller, stage := acted(t)
	hung := opened(t, controller)
	other := opened(t, controller)
	typed(t, controller, hung, "hang")

	stage.released = []string{"hello"}
	typed(t, controller, other, "hello")

	want := []string{`{"text":"hello","entered":true}`}

	if !slices.Equal(stage.received(other, "Input"), want) || stage.ended(hung) {
		t.Fatal(stage.handled)
	}

	_, err := controller.Deliver("Show", values.Encode(map[string]string{"process": hung}))
	test.Expect(t, err, "EXHAUSTED")
}

func Test_s13_only_the_process_that_opened_an_application_or_launched_a_program_reaches_it(t *testing.T) {
	controller, stage := acted(t)
	stranger := opened(t, controller)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	tool := stage.launched(t)

	for _, target := range []string{app, tool, stranger} {
		for _, operation := range []string{"Show", "Input", "Cancel"} {
			typed(t, controller, stranger, operation+":"+string(values.Encode(map[string]string{"process": target})))

			if got := stage.answers[len(stage.answers)-1]; got != missing {
				t.Fatal(operation, got)
			}
		}
	}

	for _, operation := range []string{"Show", "Input", "Cancel"} {
		_, err := controller.Deliver(operation, values.Encode(map[string]string{"process": tool}))
		test.Expect(t, err, "MISSING")
	}

	typed(t, controller, app, "Show:"+string(values.Encode(map[string]string{"process": tool})))

	if got := stage.answers[len(stage.answers)-1]; got != missing || stage.ended(app) || stage.ended(tool) {
		t.Fatal(got)
	}

	deliver(t, controller, "Cancel", map[string]string{"process": app})
	_, err := controller.Deliver("Show", values.Encode(map[string]string{"process": app}))
	test.Expect(t, err, "MISSING")
}

func Test_s05_a_result_reaches_only_the_application_that_launched_it_and_only_once(t *testing.T) {
	controller, stage := acted(t)
	opened(t, controller)

	app := opened(t, controller)
	typed(t, controller, app, launching())
	tool := stage.launched(t)
	advanced(t, controller)

	want := []string{`{"process":"` + tool + `","code":7}`}

	if !slices.Equal(stage.received(app, "Finish"), want) || stage.finishes() != 1 || !stage.ended(tool) {
		t.Fatal(stage.handled)
	}

	deliver(t, controller, "Launch", map[string]any{"program": "tool", "arguments": []string{}})
	advanced(t, controller)

	if stage.finishes() != 1 || len(stage.untaken) > 0 || len(stage.reports(t)) > 0 {
		t.Fatal(stage.handled, stage.untaken)
	}
}

func Test_s05_a_result_waits_for_a_launcher_that_is_busy(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	typed(t, controller, app, "hold")

	stage.released = []string{"hang"}
	advanced(t, controller)

	if stage.finishes() > 0 {
		t.Fatal(stage.handled)
	}

	stage.released = []string{"hang", "hold"}
	advanced(t, controller)

	if len(stage.received(app, "Finish")) != 1 || stage.finishes() != 1 {
		t.Fatal(stage.handled)
	}
}

func Test_s05_d05_a_cancelled_program_is_reported_to_its_launcher_and_to_the_journal_once(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	tool := stage.launched(t)
	typed(t, controller, app, "Cancel:"+string(values.Encode(map[string]string{"process": tool})))

	want := []string{`{"process":"` + tool + `","outcome":"UNKNOWN"}`}

	if !stage.ended(tool) || !slices.Equal(stage.received(app, "Finish"), want) {
		t.Fatal(stage.handled)
	}

	if got := stage.reports(t); !slices.Equal(got, []string{"tool was stopped before it ended"}) {
		t.Fatal(got)
	}
}

func Test_s13_d05_closing_an_application_ends_the_whole_chain_it_launched(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching(launching("hang"), "hang"))
	last := stage.launched(t)

	if stage.ended(last) {
		t.Fatal(last)
	}

	deliver(t, controller, "Cancel", map[string]string{"process": app})
	advanced(t, controller)

	if !stage.ended(app) || !stage.ended(last) || stage.finishes() > 0 || len(stage.untaken) > 0 {
		t.Fatal(stage.handled, stage.untaken)
	}

	stopped := "tool was stopped before it ended"

	if got := stage.reports(t); !slices.Equal(got, []string{stopped, stopped}) {
		t.Fatal(got)
	}
}

func Test_s13_d05_a_program_that_returns_ends_the_program_it_launched(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching(launching("hang")))
	last := stage.launched(t)

	if got := stage.reports(t); !slices.Equal(got, []string{"tool was stopped before it ended"}) ||
		!stage.ended(last) || stage.finishes() != 1 || len(stage.untaken) > 0 {
		t.Fatal(got, stage.handled)
	}
}

func Test_s13_d05_a_crashed_application_ends_what_it_launched_and_each_is_reported_once(t *testing.T) {
	controller, stage := acted(t)
	app := opened(t, controller)
	typed(t, controller, app, launching("hang"))
	tool := stage.launched(t)
	typed(t, controller, app, "crash")

	want := []string{"app faulted and was stopped", "tool was stopped before it ended"}

	if got := stage.reports(t); !slices.Equal(got, want) || !stage.ended(tool) || len(stage.untaken) > 0 {
		t.Fatal(got, stage.untaken)
	}
}

func Test_d05_closing_an_idle_application_is_silent_and_a_hung_one_is_reported_once(t *testing.T) {
	controller, stage := acted(t)
	stage.released = []string{"hello"}
	idle := opened(t, controller)
	typed(t, controller, idle, "hello")
	deliver(t, controller, "Cancel", map[string]string{"process": idle})
	advanced(t, controller)

	if got := stage.reports(t); len(got) > 0 || !stage.ended(idle) {
		t.Fatal(got)
	}

	hung := opened(t, controller)
	typed(t, controller, hung, "hang")
	deliver(t, controller, "Cancel", map[string]string{"process": hung})
	advanced(t, controller)

	if got := stage.reports(t); !slices.Equal(got, []string{"app was stopped before it ended"}) ||
		!stage.ended(hung) || len(stage.untaken) > 0 {
		t.Fatal(got, stage.untaken)
	}
}

func Test_b08_deliver_hands_every_operation_but_open_desktop_to_the_display_manager(t *testing.T) {
	controller, stage := acted(t)
	before := len(stage.handled)
	_, err := controller.Deliver("OpenDesktop", []byte("{}"))
	test.Expect(t, err, "INVALID")

	if len(stage.handled) != before {
		t.Fatal(stage.handled[before:])
	}

	_, err = controller.Deliver("Finish", []byte("{}"))
	test.Expect(t, err, "ok")

	if stage.finishes() != 1 {
		t.Fatal(stage.handled)
	}
}
