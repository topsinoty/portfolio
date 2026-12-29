package core_test

import (
	"testing"

	"topsinoty.com/lib/go/test"
	"topsinoty.com/modules/libauthpol/core"
)

func declared() []core.Rule {
	return []core.Rule{
		{Role: "reader", Target: "/home", Action: "Read"},
		{Role: "owner", Target: "os.demo#Demo", Action: "Save"},
	}
}

func Test_s04_a_policy_allows_only_the_role_target_and_action_it_declares(t *testing.T) {
	cases := []struct {
		roles          []string
		target, action string
		want           string
	}{
		{[]string{"other", "reader"}, "/home", "Read", "ok"},
		{[]string{"reader"}, "/home/a/b", "Read", "ok"},
		{[]string{"owner"}, "os.demo#Demo", "Save", "ok"},
		{[]string{"reader"}, "/homely", "Read", "DENIED"},
		{[]string{"reader"}, "/", "Read", "DENIED"},
		{[]string{"reader"}, "/home", "Write", "DENIED"},
		{[]string{"other"}, "/home", "Read", "DENIED"},
		{[]string{}, "/home", "Read", "DENIED"},
		{[]string{"owner"}, "os.demo#Demo/x", "Save", "DENIED"},
	}

	for _, asked := range cases {
		test.Expect(t, core.Check(declared(), asked.roles, asked.target, asked.action), asked.want)
	}
}

func Test_s04_changing_one_rule_changes_only_what_it_covers(t *testing.T) {
	rules := declared()
	rules[0].Target = "/tmp"

	test.Expect(t, core.Check(rules, []string{"reader"}, "/home/a", "Read"), "DENIED")
	test.Expect(t, core.Check(rules, []string{"reader"}, "/tmp/a", "Read"), "ok")
	test.Expect(t, core.Check(rules, []string{"owner"}, "os.demo#Demo", "Save"), "ok")
}

func Test_s04_v02_a_malformed_policy_allows_nothing(t *testing.T) {
	for _, malformed := range []core.Rule{
		{Target: "/home", Action: "Read"},
		{Role: "reader", Action: "Read"},
		{Role: "reader", Target: "/home"},
	} {
		test.Expect(t, core.Check([]core.Rule{malformed}, []string{"reader"}, "/home", "Read"), "DENIED")
	}

	test.Expect(t, core.Check(nil, []string{"reader"}, "/home", "Read"), "DENIED")
}
