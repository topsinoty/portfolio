package core_test

import (
	"fmt"
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/supervisor/core"
)

func Test_s09_an_expired_target_is_isolated_stopped_confirmed_restarted_and_recorded_in_that_order(t *testing.T) {
	supervisor, system := opened()
	finding := expires(t, supervisor, system, &files)

	if !slices.Equal(system.calls, []string{
		"Server os.files#Files",
		"State p1",
		"Suspend p1",
		"Kill p1",
		"ConfirmEnd p1",
		"Start os.files#Files",
		"Record p1",
	}) {
		t.Fatal(system.calls)
	}

	if !finding.StopRequested || finding.End != values.Killed || finding.Restart.Instance != "replacement" {
		t.Fatal(finding)
	}
}

func Test_s09_a_step_that_fails_ends_the_recovery_without_a_restart(t *testing.T) {
	for failing, want := range map[string][]string{
		"State":      {"State p1", "Record p1"},
		"Suspend":    {"State p1", "Suspend p1", "ConfirmEnd p1", "Record p1"},
		"Kill":       {"State p1", "Suspend p1", "Kill p1", "ConfirmEnd p1", "Record p1"},
		"ConfirmEnd": {"State p1", "Suspend p1", "Kill p1", "ConfirmEnd p1", "Record p1"},
	} {
		supervisor, system := opened()
		system.failing["ConfirmEnd"] = values.Busy
		system.failing[failing] = values.Unknown
		finding := expires(t, supervisor, system, &files)

		if !slices.Equal(system.calls[1:], want) {
			t.Fatal(failing, system.calls)
		}

		if finding.StopRequested != (failing == "ConfirmEnd") || finding.Restart.Role != nil {
			t.Fatal(failing, finding)
		}
	}
}

func Test_s09_a_target_already_ended_is_not_stopped_again(t *testing.T) {
	supervisor, system := opened()
	system.state = values.Terminated
	expires(t, supervisor, system, nil)

	if !slices.Equal(system.calls, []string{"State p1", "ConfirmEnd p1", "Record p1"}) {
		t.Fatal(system.calls)
	}
}

func Test_s09_only_a_restart_that_may_have_happened_uses_one_of_the_three(t *testing.T) {
	for _, given := range []struct {
		failure error
		want    int
	}{
		{nil, 3},
		{values.Missing, 5},
		{values.Cancelled, 5},
		{values.Unknown, 3},
		{values.Failed, 3},
	} {
		supervisor, system := opened()
		system.failing["Start"] = given.failure

		var last core.Finding

		for range 5 {
			last = expires(t, supervisor, system, &files)
		}

		if got := system.count("Start os.files#Files"); got != given.want {
			t.Fatal(given.failure, got)
		}

		if last.Restart.LimitReached != (given.want == 3) || system.count("Kill p1") != 5 {
			t.Fatal(given.failure, last)
		}
	}
}

func Test_s09_d05_a_refused_report_is_kept_and_recorded_once_without_a_second_recovery(t *testing.T) {
	supervisor, system := opened()
	watches(t, supervisor, &files)
	system.caller.Tick = 10

	for _, refusal := range []error{values.Busy, values.Closed, values.Cancelled} {
		system.failing["Record"] = refusal
		test.Expect(t, supervisor.Investigate(), refusal.Error())
	}

	delete(system.failing, "Record")
	test.Expect(t, supervisor.Investigate(), "ok")
	test.Expect(t, supervisor.Investigate(), "ok")

	if system.count("Record p1") != 4 || system.count("Kill p1") != 1 || system.count("Start os.files#Files") != 1 {
		t.Fatal(system.calls)
	}

	if system.found[3] != system.found[0] {
		t.Fatal(system.found)
	}
}

func Test_f08_a_report_that_may_have_been_recorded_is_not_sent_again(t *testing.T) {
	for _, ending := range []error{values.Unknown, values.Failed} {
		supervisor, system := opened()
		watches(t, supervisor, nil)
		system.caller.Tick = 10
		system.failing["Record"] = ending
		test.Expect(t, supervisor.Investigate(), ending.Error())
		test.Expect(t, supervisor.Investigate(), "ok")

		if len(system.found) != 1 {
			t.Fatal(ending, system.found)
		}
	}
}

func Test_s09_a_report_always_refused_is_given_up_after_sixteen_attempts(t *testing.T) {
	supervisor, system := opened()
	watches(t, supervisor, nil)
	system.caller.Tick = 10
	system.failing["Record"] = values.Closed

	for range 16 {
		test.Expect(t, supervisor.Investigate(), "CLOSED")
	}

	test.Expect(t, supervisor.Investigate(), "ok")

	if len(system.found) != 16 {
		t.Fatal(len(system.found))
	}
}

func Test_s09_expired_watches_are_investigated_in_the_order_they_were_made(t *testing.T) {
	supervisor, system := opened()

	var want []string

	for number := range 11 {
		system.caller.Process = fmt.Sprintf("p%d", number)
		_, err := supervisor.Watch(system.caller.Process, 10, nil)
		test.Expect(t, err, "ok")

		want = append(want, system.caller.Process)
	}

	system.caller.Tick = 10
	test.Expect(t, supervisor.Investigate(), "ok")

	for index, finding := range system.found {
		if finding.Target != want[index] {
			t.Fatal(system.found)
		}
	}

	if len(system.found) != len(want) {
		t.Fatal(system.found)
	}
}

func Test_s09_d05_every_refused_report_of_one_investigation_is_kept_in_order(t *testing.T) {
	supervisor, system := opened()
	watches(t, supervisor, nil)
	system.caller.Process = "p2"
	_, err := supervisor.Watch("p2", 10, nil)
	test.Expect(t, err, "ok")

	system.caller.Tick = 10
	system.failing["Record"] = values.Busy
	test.Expect(t, supervisor.Investigate(), "BUSY")
	delete(system.failing, "Record")
	system.calls = nil
	test.Expect(t, supervisor.Investigate(), "ok")
	test.Expect(t, supervisor.Investigate(), "ok")

	if !slices.Equal(system.calls, []string{"Record p1", "Record p2"}) {
		t.Fatal(system.calls)
	}
}
