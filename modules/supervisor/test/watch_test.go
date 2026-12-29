package core_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func Test_s09_a_refused_watch_observes_nothing(t *testing.T) {
	supervisor, system := opened()

	_, err := supervisor.Watch("p2", 10, nil)
	test.Expect(t, err, "DENIED")
	_, err = supervisor.Watch("p1", 0, &files)
	test.Expect(t, err, "INVALID")

	if len(system.calls) > 0 {
		t.Fatal(system.calls)
	}

	system.server = "p2"
	_, err = supervisor.Watch("p1", 10, &files)
	test.Expect(t, err, "DENIED")

	system.failing["Server"] = values.Missing
	_, err = supervisor.Watch("p1", 10, &files)
	test.Expect(t, err, "MISSING")

	system.failing["Caller"] = values.Unknown
	_, err = supervisor.Watch("p1", 10, nil)
	test.Expect(t, err, "UNKNOWN")

	delete(system.failing, "Caller")
	system.caller.Tick = 100
	test.Expect(t, supervisor.Investigate(), "ok")

	if len(system.found) > 0 {
		t.Fatal(system.found)
	}
}

func Test_s09_only_the_target_renews_or_ends_its_watch_and_a_refusal_moves_nothing(t *testing.T) {
	supervisor, system := opened()
	id := watches(t, supervisor, nil)

	system.caller.Process = "p2"
	system.caller.Tick = 5
	test.Expect(t, supervisor.Progress(id), "DENIED")
	test.Expect(t, supervisor.Unwatch(id), "DENIED")
	test.Expect(t, supervisor.Progress("none"), "MISSING")
	test.Expect(t, supervisor.Unwatch("none"), "MISSING")

	system.caller.Process = "p1"
	system.caller.Tick = 1 << 53
	test.Expect(t, supervisor.Progress(id), "INVALID")

	system.failing["Caller"] = values.Missing
	test.Expect(t, supervisor.Progress(id), "MISSING")
	test.Expect(t, supervisor.Unwatch(id), "MISSING")
	test.Expect(t, supervisor.Investigate(), "MISSING")
	delete(system.failing, "Caller")

	system.caller.Tick = 10
	test.Expect(t, supervisor.Investigate(), "ok")

	if len(system.found) != 1 {
		t.Fatal(system.found)
	}
}

func Test_s09_p02_progress_moves_the_deadline_and_unwatch_ends_it(t *testing.T) {
	supervisor, system := opened()
	renewed := watches(t, supervisor, nil)
	ended := watches(t, supervisor, nil)

	system.caller.Tick = 5
	test.Expect(t, supervisor.Progress(renewed), "ok")
	test.Expect(t, supervisor.Unwatch(ended), "ok")
	test.Expect(t, supervisor.Unwatch(ended), "MISSING")

	system.caller.Tick = 14
	test.Expect(t, supervisor.Investigate(), "ok")

	if len(system.found) > 0 {
		t.Fatal(system.found)
	}

	system.caller.Tick = 15
	test.Expect(t, supervisor.Investigate(), "ok")
	test.Expect(t, supervisor.Progress(renewed), "MISSING")

	if len(system.found) != 1 {
		t.Fatal(system.found)
	}
}
