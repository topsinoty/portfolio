package main

import (
	"bytes"
	"encoding/json"
	"testing"

	"github.com/BurntSushi/toml"
)

func shippedSeeds(t *testing.T) ([]byte, [][]byte) {
	t.Helper()
	source := shipped(t, "os/etc/plan.toml")
	written, failure := parsePlan(source)
	expect(t, failure, "ok")
	var seeds [][]byte
	for _, name := range written.Seeds {
		seeds = append(seeds, shipped(t, "modules/"+name+"/build/artifact.wasm"))
	}
	return source, seeds
}

func Test_b10_the_reviewed_policy_is_what_the_shipped_seeds_declare_for_the_roles_they_fill(t *testing.T) {
	source, seeds := shippedSeeds(t)
	found, failure := derive(source, seeds, desktopSettings(t))
	expect(t, failure, "ok")
	if !bytes.Equal(found.policy, shipped(t, "os/etc/policy.json")) || len(found.roles) != 6 || len(found.choices) != 1 {
		t.Fatal(string(found.policy))
	}
	var declared policyEntry
	if failure := json.Unmarshal(found.policy, &declared); failure != nil {
		t.Fatal(failure)
	}
	for _, rule := range *declared.Approve {
		if rule.Role == "os.program#Program" && rule.Target != "os.session#Session" {
			t.Fatal(rule)
		}
	}
}

func Test_b10_v02_a_plan_its_seeds_do_not_match_derives_nothing(t *testing.T) {
	source, seeds := shippedSeeds(t)
	swap := func(from, to string) []byte {
		changed := bytes.Replace(source, []byte(from), []byte(to), 1)
		if bytes.Equal(changed, source) {
			t.Fatal(from)
		}
		return changed
	}
	cases := []struct {
		source []byte
		seeds  [][]byte
		want   string
	}{
		{source, seeds[1:], "INVALID"},
		{source, append([][]byte{seeds[1], seeds[0]}, seeds[2:]...), "INVALID"},
		{append([]byte("unread = 1\n"), source...), seeds, "INVALID"},
		{swap("kernel = 'kernel'", ""), seeds, "INVALID"},
		{swap("artifact = 'reset'", "artifact = 'journal'"), seeds, "INVALID"},
		{swap("artifact = 'reset'", "artifact = 'absent'"), seeds, "INVALID"},
		{swap("'os.journal#Journal'", "'os.absent#Absent'"), seeds, "MISSING"},
		{swap("profile = 'browser-component'", "profile = 'other'"), seeds, "UNSUPPORTED"},
	}
	for index, asked := range cases {
		found, failure := derive(asked.source, asked.seeds, desktopSettings(t))
		if reason(failure) != asked.want || len(found.policy) > 0 {
			t.Fatal(index, reason(failure))
		}
	}
}

func Test_b10_start_grants_only_what_the_policy_it_receives_approves(t *testing.T) {
	for _, answered := range inspected(t, `{"id": "desktop", "approve": [], "facilities": []}`) {
		if answered.Err.Rejected.Reason != "DENIED" {
			t.Fatal(answered)
		}
	}
}

func Test_f06_every_value_the_profile_states_is_read(t *testing.T) {
	var entry profileEntry
	meta, failure := toml.Decode(string(shipped(t, "os/etc/profile.toml")), &entry)
	if failure != nil || len(meta.Undecoded()) > 0 {
		t.Fatal(failure, meta.Undecoded())
	}
}
