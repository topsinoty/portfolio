package test

import (
	"testing"
)

func Expect(t *testing.T, err error, want string) {
	t.Helper()

	got := "ok"

	if err != nil {
		got = err.Error()
	}

	if got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}
