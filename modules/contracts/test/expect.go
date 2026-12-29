package test

import (
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func Expect(t *testing.T, failure values.Failure, want string) {
	t.Helper()

	if got := failure.String(); got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}
