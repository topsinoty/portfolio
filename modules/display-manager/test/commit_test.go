package core_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/display-manager/core"
)

func Test_s11_a_refused_save_publishes_nothing(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))
	system.refused = values.Exhausted

	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "EXHAUSTED")
	test.Expect(t, manager.Arrange(core.Place{Key: "w1", Width: 1, Height: 1}), "EXHAUSTED")
	system.refused = nil
	test.Expect(t, manager.Arrange(core.Minimize{Key: "w2"}), "ok")
	system.logged(t, "Save", "Save", "Save")
	system.holds(t, "w1:p1", "w2:p2")

	if system.committed.Focused != "" || system.committed.Windows[0].Width != 10 {
		t.Fatal(system.committed)
	}
}

func Test_s11_a_conflict_adopts_the_new_session_and_applies_the_change_once_more(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))
	system.replace(core.Desk{Windows: []core.Window{window("w2"), window("w3")}})

	test.Expect(t, manager.Arrange(core.Focus{Key: "w2"}), "ok")
	system.logged(t, "Save", "Restore", "Cancel p1", "Save")
	system.holds(t, "w3:", "w2:p2")
}

func Test_s11_a_change_the_new_session_refuses_still_saves_that_session(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))
	system.replace(core.Desk{Windows: []core.Window{window("w2")}})

	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "MISSING")
	system.logged(t, "Save", "Restore", "Cancel p1", "Save")
	system.holds(t, "w2:p2")
}

func Test_s11_a_session_is_adopted_only_when_the_applications_it_dropped_are_stopped(t *testing.T) {
	manager, system := opened(t, window("w1"))
	system.replace(core.Desk{})
	system.stuck = values.Unknown

	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "UNKNOWN")
	system.logged(t, "Save", "Restore", "Cancel p1")
	system.stuck = nil

	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "MISSING")
	system.logged(t, "Save", "Restore", "Cancel p1", "Save")
	system.holds(t)
}

func Test_s11_a_save_that_ended_unknown_is_found_by_the_next_change(t *testing.T) {
	manager, system := opened(t, window("w1"))
	system.refused = values.Unknown
	system.lands = true

	_, err := manager.Open("demo")
	test.Expect(t, err, "UNKNOWN")
	system.logged(t, "Open demo", "Save", "Cancel p2")
	system.refused = nil

	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "ok")
	system.logged(t, "Save", "Restore", "Save")
	system.holds(t, "w2:", "w1:p1")
}

func Test_s11_a_refused_restore_after_a_conflict_is_recovered_by_the_next_change(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))
	system.replace(core.Desk{Windows: []core.Window{window("w2")}})
	system.damaged = values.Unknown

	test.Expect(t, manager.Arrange(core.Focus{Key: "w2"}), "UNKNOWN")
	system.logged(t, "Save", "Restore")
	system.damaged = nil

	test.Expect(t, manager.Arrange(core.Focus{Key: "w2"}), "ok")
	system.logged(t, "Save", "Restore", "Cancel p1", "Save")
	system.holds(t, "w2:p2")
}

func Test_s11_a_refused_save_after_a_conflict_cancels_what_was_opened(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))
	system.replace(core.Desk{Windows: []core.Window{window("w2")}})
	system.refused = values.Exhausted

	_, err := manager.Open("demo")
	test.Expect(t, err, "EXHAUSTED")
	system.logged(t, "Open demo", "Save", "Restore", "Cancel p1", "Save", "Cancel p3")
	system.refused = nil

	test.Expect(t, manager.Arrange(core.Focus{Key: "w2"}), "ok")
	system.logged(t, "Save")
	system.holds(t, "w2:p2")
}
