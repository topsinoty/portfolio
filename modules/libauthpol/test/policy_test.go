package libauthpol_test

import (
	"testing"

	"topsinoty.com/modules/libauthpol"
)

const declared = "allow = [{ role = 'reader', target = '/home', action = 'Read' }, { role = 'owner', target = 'os.demo#Demo', action = 'Save' }]"

func Test_s04_a_policy_allows_only_the_role_target_and_action_it_declares(t *testing.T) {
	policy := libauthpol.Parse([]byte(declared))

	cases := []struct {
		roles          []string
		target, action string
		allowed        bool
	}{
		{[]string{"other", "reader"}, "/home", "Read", true},
		{[]string{"reader"}, "/home/a/b", "Read", true},
		{[]string{"owner"}, "os.demo#Demo", "Save", true},
		{[]string{"reader"}, "/homely", "Read", false},
		{[]string{"reader"}, "/", "Read", false},
		{[]string{"reader"}, "/home", "Write", false},
		{[]string{"other"}, "/home", "Read", false},
		{[]string{}, "/home", "Read", false},
		{[]string{"owner"}, "os.demo#Demo/x", "Save", false},
	}

	for _, asked := range cases {
		if policy.Allows(asked.roles, asked.target, asked.action) != asked.allowed {
			t.Fatal(asked)
		}
	}
}

func Test_s04_changing_one_rule_changes_only_what_it_covers(t *testing.T) {
	policy := libauthpol.Parse([]byte(declared))
	delete(policy, libauthpol.Rule{Role: "reader", Target: "/home", Action: "Read"})
	policy[libauthpol.Rule{Role: "reader", Target: "/tmp", Action: "Read"}] = true

	reader := []string{"reader"}

	if policy.Allows(reader, "/home/a", "Read") || !policy.Allows(reader, "/tmp/a", "Read") ||
		!policy.Allows([]string{"owner"}, "os.demo#Demo", "Save") {
		t.Fatal(policy)
	}
}

func Test_s04_v02_a_malformed_policy_allows_nothing(t *testing.T) {
	for _, source := range []string{"allow = [", "allow = 1", "allow = [{ role = 'reader', target = '/home' }]", "permit = []", declared + "\nextra = 1"} {
		if policy := libauthpol.Parse([]byte(source)); len(policy) > 0 {
			t.Fatal(source, policy)
		}
	}
}
