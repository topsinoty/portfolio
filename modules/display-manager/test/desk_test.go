package core_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/display-manager/core"
)

func Test_d03_each_change_edits_only_what_it_names(t *testing.T) {
	manager, system := opened(t, window("w1"), window("w2"))

	test.Expect(t, manager.Arrange(core.Focus{Key: "w1"}), "ok")
	system.holds(t, "w2:p2", "w1:p1")

	test.Expect(t, manager.Arrange(core.Minimize{Key: "w2", Minimized: true}), "ok")

	if system.committed.Focused != "w1" || !system.committed.Windows[0].Minimized {
		t.Fatal(system.committed)
	}

	test.Expect(t, manager.Arrange(core.Minimize{Key: "w1", Minimized: true}), "ok")

	if system.committed.Focused != "" {
		t.Fatal(system.committed)
	}

	test.Expect(t, manager.Arrange(core.Focus{Key: "w2"}), "ok")
	system.holds(t, "w1:p1", "w2:p2")

	if system.committed.Focused != "w2" || system.committed.Windows[1].Minimized {
		t.Fatal(system.committed)
	}

	place := core.Place{Key: "w1", X: -5, Y: 7, Width: 300, Height: 200}
	test.Expect(t, manager.Arrange(place), "ok")
	placed := system.committed.Windows[0]
	want := core.Window{
		Key:         "w1",
		Application: "demo",
		Process:     "p1",
		X:           -5,
		Y:           7,
		Width:       300,
		Height:      200,
		Minimized:   true,
	}

	if placed != want {
		t.Fatal(placed)
	}
}

func Test_d03_a_refused_change_is_never_saved(t *testing.T) {
	manager, system := opened(t, window("w1"))

	for _, given := range []struct {
		change core.Change
		want   string
	}{
		{core.Place{Key: "w1", Width: 0, Height: 1}, "INVALID"},
		{core.Place{Key: "w1", Width: 1, Height: 0}, "INVALID"},
		{core.Place{Key: "none", Width: 0, Height: 0}, "INVALID"},
		{core.Place{Key: "none", Width: 1, Height: 1}, "MISSING"},
		{core.Minimize{Key: "none"}, "MISSING"},
		{core.Focus{Key: "none"}, "MISSING"},
	} {
		test.Expect(t, manager.Arrange(given.change), given.want)
	}

	test.Expect(t, manager.Close("none"), "MISSING")
	test.Expect(t, manager.Input("none", "a", false), "MISSING")
	system.logged(t)
}

func Test_d03_a_fresh_key_follows_the_highest_one_in_use(t *testing.T) {
	manager, system := opened(t, window("w7"), window("other"), window("w2"))

	key, err := manager.Open("demo")
	test.Expect(t, err, "ok")

	if key != "w8" || system.committed.Focused != "w8" {
		t.Fatal(key, system.committed)
	}

	test.Expect(t, manager.Close("w7"), "ok")
	system.holds(t, "other:p2", "w2:p3", "w8:p4")
}
