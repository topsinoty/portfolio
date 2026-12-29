package core_test

import (
	"reflect"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/display-server/core"
)

func incomplete() []core.Arrangement {
	absent := "c"
	unfocusable := arranged("a", "b")
	unfocusable.Focused = &absent

	return []core.Arrangement{arranged("a", "a"), unfocusable, {Focused: &absent}}
}

func Test_s11_a_save_commits_in_order_and_the_next_one_must_name_its_revision(t *testing.T) {
	server, machine, first := opened(t)

	second, err := server.Save(first, arranged("a"), nil)
	test.Expect(t, err, "ok")
	machine.called(t, "checkpoint", "save", "show")

	if machine.stored.Revision != second || machine.stored.FilesRevision != "files-1" {
		t.Fatal(machine.stored)
	}

	if !reflect.DeepEqual(machine.stored, machine.shown) {
		t.Fatal(machine.stored, machine.shown)
	}

	_, err = server.Save(first, arranged("b"), nil)
	test.Expect(t, err, "CONFLICT")
	machine.called(t)

	_, err = server.Save("", core.Arrangement{}, nil)
	test.Expect(t, err, "ok")
}

func Test_s11_s12_v02_an_incomplete_arrangement_is_refused_before_anything_is_called(t *testing.T) {
	server, machine, revision := opened(t)

	for _, arrangement := range incomplete() {
		_, err := server.Save(revision, arrangement, nil)
		test.Expect(t, err, "INVALID")
		_, err = server.Save("", arrangement, nil)
		test.Expect(t, err, "INVALID")
	}

	machine.called(t)
}

func Test_s11_v02_a_refused_commit_publishes_nothing(t *testing.T) {
	server, machine, revision := opened(t)
	before := machine.stored

	refuse := func(want string, calls ...string) {
		t.Helper()
		machine.as("manager", "p1")
		_, err := server.Save(revision, arranged("b"), core.Serving{"new": "b"})
		test.Expect(t, err, want)
		machine.called(t, calls...)
		machine.as("application", "pa")
		test.Expect(t, server.Draw(core.Surface{Text: "lost"}), want)
		machine.called(t, calls...)
		recalls(t, server, "")
		machine.as("application", "new")
		_, _, err = server.Recall()
		test.Expect(t, err, "MISSING")
		machine.called(t)
	}

	machine.unkept = values.Unknown
	refuse("UNKNOWN", "checkpoint")
	machine.unkept = nil
	machine.unsaved = values.Exhausted
	refuse("EXHAUSTED", "checkpoint", "save")

	if !reflect.DeepEqual(machine.stored, before) {
		t.Fatal(machine.stored)
	}
}

func Test_s11_f08_an_uncertain_commit_shows_nothing_and_the_store_says_whether_it_happened(t *testing.T) {
	for _, lands := range []bool{false, true} {
		server, machine, first := opened(t)
		machine.unsaved = values.Unknown
		machine.lands = lands

		second, err := server.Save(first, arranged("b"), core.Serving{"new": "b"})
		test.Expect(t, err, "UNKNOWN")
		machine.called(t, "checkpoint", "save")
		machine.unsaved = nil

		want := first

		if lands {
			want = second
		}

		restored, _, err := server.Restore()
		test.Expect(t, err, "ok")
		machine.called(t, "load", "restore files-1")

		if restored.Revision != want {
			t.Fatal(restored.Revision, want)
		}

		machine.as("application", "new")
		_, _, err = server.Recall()
		test.Expect(t, err, "MISSING")
		machine.as("application", "pb")
		recalls(t, server, "")
	}
}

func Test_s11_d04_restore_reads_once_restores_the_files_and_reports_first_use(t *testing.T) {
	machine := &machine{role: "manager"}
	server := started(machine)

	for range 2 {
		_, found, err := server.Restore()
		test.Expect(t, err, "ok")

		if found {
			t.Fatal("nothing was committed")
		}
	}

	machine.called(t, "load")

	_, saved, _ := opened(t)
	restarted := started(saved)
	saved.unread = values.Busy
	_, _, err := restarted.Restore()
	test.Expect(t, err, "BUSY")
	saved.unread = nil
	saved.unrestored = values.Missing
	_, _, err = restarted.Restore()
	test.Expect(t, err, "MISSING")
	saved.unrestored = nil
	restored, found, err := restarted.Restore()
	test.Expect(t, err, "ok")
	saved.called(t, "load", "load", "restore files-1", "restore files-1")

	if !found || !reflect.DeepEqual(restored, saved.stored) {
		t.Fatal(restored)
	}
}

func Test_s11_d04_v02_a_broken_stored_session_restores_no_files_and_can_be_replaced(t *testing.T) {
	broken := []core.Session{{
		Revision:    "r",
		Arrangement: arranged("a"),
		Held:        map[string]core.Surface{"b": {}},
	}}

	for _, arrangement := range incomplete() {
		broken = append(broken, core.Session{Revision: "r", Arrangement: arrangement})
	}

	for _, session := range broken {
		machine := &machine{role: "manager", stored: session}
		server := started(machine)

		_, _, err := server.Restore()
		test.Expect(t, err, "INVALID")
		_, err = server.Save("r", arranged("a"), nil)
		test.Expect(t, err, "INVALID")
		machine.called(t, "load", "load")

		_, err = server.Save("", core.Arrangement{}, nil)
		test.Expect(t, err, "ok")
		_, _, err = server.Restore()
		test.Expect(t, err, "ok")
	}
}
