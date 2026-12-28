package main

import "testing"

func Test_s04_malformed_rules_fail_closed(t *testing.T) {
	for _, source := range []string{"allow = [{ target = 'x' }]", "deny = []"} {
		if _, sound := rules(source); sound {
			t.Fatalf("rules %q were accepted", source)
		}
	}
}
