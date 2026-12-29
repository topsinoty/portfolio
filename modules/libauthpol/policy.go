package libauthpol

import (
	"slices"
	"strings"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type Rule struct {
	Role   string `json:"role" toml:"role" validate:"required"`
	Target string `json:"target" toml:"target" validate:"required"`
	Action string `json:"action" toml:"action" validate:"required"`
}

type Policy map[Rule]bool

func New(rules []Rule) Policy {
	policy := Policy{}

	for _, rule := range rules {
		policy[rule] = true
	}

	return policy
}

func Parse(source []byte) Policy {
	type written struct {
		Allow []Rule `toml:"allow" validate:"dive"`
	}

	declared, _ := input.TOML[written](source, values.Invalid)

	return New(declared.Allow)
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
