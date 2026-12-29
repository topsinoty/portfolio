package core_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/fs/core"
	"topsinoty.com/modules/libauthpol"
)

func Test_s07_a_path_is_resolved_by_its_text_alone_with_slash_as_the_only_separator(t *testing.T) {
	files, _, caller := opened()
	moves(t, files, "home", "/home")

	for given, want := range map[string]string{
		".":               "/home",
		"a":               "/home/a",
		"a/":              "/home/a",
		".//a///b/./c":    "/home/a/b/c",
		"absent/../a":     "/home/a",
		"..":              "/",
		"../a":            "/a",
		"/":               "/",
		"//a":             "/a",
		"/a/../home/x":    "/home/x",
		"...":             "/home/...",
		"..a":             "/home/..a",
		`..\..\a`:         `/home/..\..\a`,
		"C:/a":            "/home/C:/a",
		"NUL":             "/home/NUL",
		" é":              "/home/ é",
		"../../a":         "",
		"/..":             "",
		"/../home":        "",
		"/home/../../a":   "",
		"a/../../../home": "",
	} {
		caller.asked = nil
		_, err := files.Stat(given)

		if want == "" {
			test.Expect(t, err, "DENIED")
			continue
		}

		if !slices.Equal(caller.asked, []string{"Stat " + want}) {
			t.Fatal(given, caller.asked)
		}
	}
}

func Test_s04_authority_covers_whole_names_of_the_canonical_path_and_a_denial_reaches_no_storage(t *testing.T) {
	files, disk, caller := opened()
	caller.policy = libauthpol.Parse([]byte("allow = [{ role = 'user', target = '/home', action = 'Stat' }]"))

	for _, given := range []string{"/", "/homely", "/home/../a", "home/..", "/home/../homely"} {
		_, err := files.Stat(given)
		test.Expect(t, err, "DENIED")
	}

	_, err := files.Read("/home/a")
	test.Expect(t, err, "DENIED")
	_, err = files.List("/home")
	test.Expect(t, err, "DENIED")
	_, err = files.Chdir("/home")
	test.Expect(t, err, "DENIED")
	_, err = files.Checkpoint()
	test.Expect(t, err, "DENIED")
	test.Expect(t, files.Write("/home/a", nil), "DENIED")
	test.Expect(t, files.Restore("kept"), "DENIED")

	if disk.touched > 0 {
		t.Fatal(disk.touched)
	}

	_, err = files.Stat("/a/../home")
	test.Expect(t, err, "ok")
}

func Test_s07_a_refused_chdir_changes_no_working_directory_and_a_process_starts_at_the_root(t *testing.T) {
	files, _, caller := opened()
	test.Expect(t, files.Write("/home/a", nil), "ok")
	moves(t, files, "/home", "/home")

	for given, want := range map[string]string{"a": "INVALID", "b": "MISSING", "../..": "DENIED"} {
		_, err := files.Chdir(given)
		test.Expect(t, err, want)
		moves(t, files, ".", "/home")
	}

	caller.process = "p2"
	moves(t, files, ".", "/")
	caller.process = "p1"
	moves(t, files, "..", "/")
	moves(t, files, ".", "/")
}

func Test_s07_s08_a_restore_keeps_working_directories_and_one_it_removed_is_missing(t *testing.T) {
	files, disk, _ := opened()
	disk.revisions["bare"] = core.Tree{"/": {Directory: true}, "/a": {Contents: []byte("a")}}
	disk.revisions["full"] = core.Tree{"/": {Directory: true}, "/home": {Directory: true}}

	moves(t, files, "/home", "/home")
	test.Expect(t, files.Restore("bare"), "ok")
	_, err := files.Stat(".")
	test.Expect(t, err, "MISSING")
	test.Expect(t, files.Write("b", nil), "MISSING")
	holds(t, files, "../a", "a")

	test.Expect(t, files.Restore("full"), "ok")
	moves(t, files, ".", "/home")
}
