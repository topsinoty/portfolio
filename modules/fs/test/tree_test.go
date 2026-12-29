package core_test

import (
	"maps"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/fs/core"
)

func damaged() []core.Tree {
	directory := core.Node{Directory: true}
	file := core.Node{}

	return []core.Tree{
		{},
		{"/": file},
		{"/home": directory},
		{"/": directory, "": directory},
		{"/": directory, "a": file},
		{"/": directory, "//a": file},
		{"/": directory, "/a/": directory},
		{"/": directory, "/../a": file},
		{"/": directory, "/a/b": file},
		{"/": directory, "/a": file, "/a/b": file},
	}
}

func Test_s06_v02_a_saved_tree_that_breaks_an_invariant_is_refused_and_left_as_it_was(t *testing.T) {
	for _, tree := range damaged() {
		files, disk, _ := opened()
		disk.saved = maps.Clone(tree)

		_, err := files.Stat("/")
		test.Expect(t, err, "INVALID")
		test.Expect(t, files.Write("/x", nil), "INVALID")
		_, err = files.Checkpoint()
		test.Expect(t, err, "INVALID")

		if len(disk.saved) != len(tree) || len(disk.revisions) > 0 {
			t.Fatal(tree, disk)
		}
	}
}

func Test_s08_v02_a_revision_that_breaks_an_invariant_is_refused_before_anything_changes(t *testing.T) {
	for _, tree := range damaged() {
		files, disk, caller := opened()
		test.Expect(t, files.Write("/home/a", []byte("a")), "ok")
		disk.revisions["damaged"] = tree

		test.Expect(t, files.Restore("damaged"), "INVALID")
		test.Expect(t, files.Restore("absent"), "MISSING")
		holds(t, files, "/home/a", "a")
		holds(t, core.New(disk, caller), "/home/a", "a")
	}
}

func Test_s08_a_revision_never_changes_and_replaces_even_a_damaged_tree(t *testing.T) {
	files, disk, caller := opened()
	test.Expect(t, files.Write("/home/a", []byte("one")), "ok")
	revision, err := files.Checkpoint()
	test.Expect(t, err, "ok")
	test.Expect(t, files.Write("/home/a", []byte("two")), "ok")
	test.Expect(t, files.Write("/home/b", nil), "ok")

	disk.saved = core.Tree{}
	restarted := core.New(disk, caller)
	_, err = restarted.Read("/home/a")
	test.Expect(t, err, "INVALID")
	test.Expect(t, restarted.Restore(revision), "ok")
	holds(t, restarted, "/home/a", "one")
	_, err = restarted.Read("/home/b")
	test.Expect(t, err, "MISSING")
}

func Test_s06_v02_a_refused_save_publishes_nothing_and_an_uncertain_one_is_read_again(t *testing.T) {
	files, disk, _ := opened()
	disk.refused = values.Closed
	_, err := files.Read("/home/a")
	test.Expect(t, err, "CLOSED")

	disk.refused = nil
	test.Expect(t, files.Write("/home/a", []byte("old")), "ok")
	revision, err := files.Checkpoint()
	test.Expect(t, err, "ok")
	test.Expect(t, files.Write("/home/a", []byte("new")), "ok")

	disk.refused = values.Exhausted
	test.Expect(t, files.Write("/home/a", []byte("lost")), "EXHAUSTED")
	test.Expect(t, files.Restore(revision), "EXHAUSTED")
	_, err = files.Checkpoint()
	test.Expect(t, err, "EXHAUSTED")
	holds(t, files, "/home/a", "new")

	disk.refused = values.Unknown
	test.Expect(t, files.Write("/home/a", []byte("lost")), "UNKNOWN")
	disk.refused = nil
	holds(t, files, "/home/a", "new")

	disk.refused = values.Unknown
	disk.lands = true
	test.Expect(t, files.Restore(revision), "UNKNOWN")
	disk.refused = nil
	holds(t, files, "/home/a", "old")
}
