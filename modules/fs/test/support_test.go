package core_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/fs/core"
	"topsinoty.com/modules/libauthpol"
)

const everything = "allow = [" +
	"{ role = 'user', target = '/', action = 'Chdir' }," +
	"{ role = 'user', target = '/', action = 'Checkpoint' }," +
	"{ role = 'user', target = '/', action = 'List' }," +
	"{ role = 'user', target = '/', action = 'Read' }," +
	"{ role = 'user', target = '/', action = 'Restore' }," +
	"{ role = 'user', target = '/', action = 'Stat' }," +
	"{ role = 'user', target = '/', action = 'Write' }]"

type disk struct {
	saved     core.Tree
	revisions map[string]core.Tree
	refused   error
	lands     bool
	touched   int
}

func (disk *disk) Load() (core.Tree, bool, error) {
	disk.touched++

	return disk.saved, disk.saved != nil, disk.refused
}

func (disk *disk) Save(tree core.Tree) error {
	disk.touched++

	if disk.refused == nil || disk.lands {
		disk.saved = tree
	}

	return disk.refused
}

func (disk *disk) Retain(tree core.Tree) (string, error) {
	disk.touched++

	if disk.refused != nil {
		return "", disk.refused
	}

	disk.revisions["kept"] = tree

	return "kept", nil
}

func (disk *disk) Retrieve(revision string) (core.Tree, error) {
	disk.touched++

	tree, found := disk.revisions[revision]

	if !found {
		return nil, values.Missing
	}

	return tree, nil
}

type caller struct {
	process string
	policy  libauthpol.Policy
	asked   []string
}

func (caller *caller) Caller() (core.Caller, error) {
	return core.Caller{Process: caller.process, Authorize: caller.authorize}, nil
}

func (caller *caller) authorize(path, operation string) error {
	caller.asked = append(caller.asked, operation+" "+path)

	if caller.policy.Allows([]string{"user"}, path, operation) {
		return nil
	}

	return values.Denied
}

func opened() (*core.Files, *disk, *caller) {
	disk := &disk{revisions: map[string]core.Tree{}}
	caller := &caller{process: "p1", policy: libauthpol.Parse([]byte(everything))}

	return core.New(disk, caller), disk, caller
}

func holds(t *testing.T, files *core.Files, path, want string) {
	t.Helper()

	contents, err := files.Read(path)
	test.Expect(t, err, "ok")

	if string(contents) != want {
		t.Fatalf("got %q, want %q", contents, want)
	}
}

func moves(t *testing.T, files *core.Files, path, want string) {
	t.Helper()

	directory, err := files.Chdir(path)
	test.Expect(t, err, "ok")

	if directory != want {
		t.Fatalf("got %s, want %s", directory, want)
	}
}
