package boot_test

import (
	"testing"

	"topsinoty.com/modules/boot/adapters"
)

func Test_s02_a_module_that_was_not_made_ready_says_why(t *testing.T) {
	for answer, want := range map[string][2]string{
		`{"name":"notes"}`:                     {"notes", ""},
		`{"name":"notes","reason":"MISSING"}`:  {"notes", "MISSING"},
		`{"name":"notes","outcome":"TIMEOUT"}`: {"notes", "TIMEOUT"},
		`{}`:                                   {"", ""},
	} {
		name, problem := adapters.Encoding{}.Resumed([]byte(answer))

		if name != want[0] || problem != want[1] {
			t.Error(answer, name, problem)
		}
	}
}
