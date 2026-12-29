package libauthpol

import (
	"slices"
	"strings"

	"github.com/BurntSushi/toml"
)

type Rule struct {
	Role   string `json:"role" toml:"role"`
	Target string `json:"target" toml:"target"`
	Action string `json:"action" toml:"action"`
}

type Policy map[Rule]bool

func New(rules []Rule) (Policy, bool) {
	policy := Policy{}

	for _, rule := range rules {
		if rule.Role == "" || rule.Target == "" || rule.Action == "" {
			return Policy{}, false
		}

		policy[rule] = true
	}

	return policy, true
}

func Parse(source []byte) Policy {
	var declared struct {
		Allow []Rule `toml:"allow"`
	}

	meta, failure := toml.Decode(string(source), &declared)

	if failure != nil || len(meta.Undecoded()) > 0 {
		return Policy{}
	}

	policy, _ := New(declared.Allow)

	return policy
}

func covers(scope, target string) bool {
	return scope == target ||
		strings.HasPrefix(scope, "/") && strings.HasPrefix(target, strings.TrimSuffix(scope, "/")+"/")
}

func (policy Policy) Allows(roles []string, target, action string) bool {
	for rule := range policy {
		if rule.Action == action && slices.Contains(roles, rule.Role) && covers(rule.Target, target) {
			return true
		}
	}

	return false
}
