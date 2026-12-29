package core_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/display-manager/core"
)

func Test_d03_everything_is_closed_before_the_desktop_is_open(t *testing.T) {
	manager, system := closed(window("w1"))

	_, err := manager.Open("demo")
	test.Expect(t, err, "CLOSED")
	test.Expect(t, manager.Arrange(core.Place{Key: "w1"}), "CLOSED")
	test.Expect(t, manager.Close("w1"), "CLOSED")
	test.Expect(t, manager.Input("w1", "a", false), "CLOSED")
	system.logged(t)
}

func Test_d04_the_desktop_opens_every_application_then_saves_then_shows(t *testing.T) {
	missing := window("w1")
	missing.Application = "gone"
	manager, system := closed(missing, window("w2"))

	test.Expect(t, manager.OpenDesktop(), "ok")
	system.logged(t, "Restore", "Open gone", "Record w1 MISSING", "Open demo", "Save", "Show p1")
	system.holds(t, "w1:", "w2:p1")

	test.Expect(t, manager.OpenDesktop(), "ok")
	system.logged(t)
}

func Test_d04_a_desktop_that_could_not_be_saved_stays_closed_and_starts_nothing_twice(t *testing.T) {
	manager, system := closed(window("w1"))
	system.refused = values.Exhausted

	test.Expect(t, manager.OpenDesktop(), "EXHAUSTED")
	system.logged(t, "Restore", "Open demo", "Save")
	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "CLOSED")
	system.refused = nil

	test.Expect(t, manager.OpenDesktop(), "ok")
	system.logged(t, "Restore", "Save", "Show p1")
}

func Test_d04_a_session_that_cannot_be_restored_opens_nothing(t *testing.T) {
	manager, system := closed(window("w1"))
	system.damaged = values.Invalid

	test.Expect(t, manager.OpenDesktop(), "INVALID")
	system.logged(t, "Restore")
	test.Expect(t, manager.Close("w1"), "CLOSED")
}

func Test_s11_s13_a_session_replaced_while_the_desktop_opens_has_its_applications_opened_too(t *testing.T) {
	manager, system := closed(window("w1"), window("w2"))
	system.replacing = &core.Desk{Windows: []core.Window{window("w2"), window("w3")}}

	test.Expect(t, manager.OpenDesktop(), "ok")
	system.holds(t, "w2:p2", "w3:p3")
	system.logged(t,
		"Restore",
		"Open demo",
		"Open demo",
		"Save",
		"Restore",
		"Cancel p1",
		"Open demo",
		"Save",
		"Show p2",
		"Show p3",
	)
}

func Test_s13_an_application_is_opened_then_saved_then_shown(t *testing.T) {
	manager, system := opened(t)

	_, err := manager.Open("demo")
	test.Expect(t, err, "ok")
	system.logged(t, "Open demo", "Save", "Show p1")

	_, err = manager.Open("gone")
	test.Expect(t, err, "MISSING")
	system.logged(t, "Open gone")
}

func Test_s13_a_refused_save_cancels_the_opened_application(t *testing.T) {
	manager, system := opened(t)
	system.refused = values.Exhausted

	_, err := manager.Open("demo")
	test.Expect(t, err, "EXHAUSTED")
	system.logged(t, "Open demo", "Save", "Cancel p1")
	system.holds(t)
}

func Test_s13_input_reaches_an_ended_application_once_after_it_is_opened_again(t *testing.T) {
	manager, system := opened(t, window("w1"))

	test.Expect(t, manager.Input("w1", "a", false), "ok")
	system.logged(t, "Input p1")
	delete(system.running, "p1")

	test.Expect(t, manager.Input("w1", "b", true), "ok")
	system.logged(t, "Input p1", "Open demo", "Save", "Show p2", "Input p2")
	system.holds(t, "w1:p2")

	if system.running["p2"] != "b" {
		t.Fatal(system.running)
	}

	for _, refused := range []error{values.Exhausted, values.Unknown} {
		system.stuck = refused
		test.Expect(t, manager.Input("w1", "c", false), refused.Error())
		system.logged(t, "Input p2")
	}
}

func Test_s13_input_for_a_window_the_new_session_dropped_cancels_what_it_opened(t *testing.T) {
	manager, system := opened(t, window("w1"))
	delete(system.running, "p1")
	system.replace(core.Desk{})

	test.Expect(t, manager.Input("w1", "a", false), "MISSING")
	system.logged(t, "Input p1", "Open demo", "Save", "Restore", "Cancel p1", "Save", "Cancel p2")

	if len(system.running) != 0 {
		t.Fatal(system.running)
	}
}

func Test_d01_close_cancels_before_it_removes_the_window(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))
	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "ok")
	system.log = nil
	system.stuck = values.Unknown

	test.Expect(t, manager.Close("w1"), "UNKNOWN")
	system.logged(t, "Cancel p1")
	system.holds(t, "w2:p2", "w1:p1")
	system.stuck = nil

	test.Expect(t, manager.Close("w1"), "ok")
	system.logged(t, "Cancel p1", "Save")
	system.holds(t, "w2:p2")

	if system.committed.Focused != "" {
		t.Fatal(system.committed)
	}

	delete(system.running, "p2")
	test.Expect(t, manager.Close("w2"), "ok")
	system.logged(t, "Cancel p2", "Save")
}

func Test_d01_closing_a_window_without_an_application_cancels_nothing(t *testing.T) {
	missing := window("w1")
	missing.Application = "gone"
	manager, system := opened(t, missing)

	test.Expect(t, manager.Close("w1"), "ok")
	system.logged(t, "Save")
	system.holds(t)
}

func Test_d01_closing_a_window_the_new_session_dropped_is_missing(t *testing.T) {
	manager, system := opened(t, window("w1"))
	system.replace(core.Desk{})

	test.Expect(t, manager.Close("w1"), "MISSING")
	system.logged(t, "Cancel p1", "Save", "Restore", "Cancel p1", "Save")
}

func Test_s13_input_for_a_missing_application_is_refused_as_its_open_is(t *testing.T) {
	missing := window("w1")
	missing.Application = "gone"
	manager, system := opened(t, missing)

	test.Expect(t, manager.Input("w1", "a", false), "MISSING")
	system.logged(t, "Open gone")
}
