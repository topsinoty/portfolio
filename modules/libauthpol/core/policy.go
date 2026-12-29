package core

import (
	"slices"
	"strings"

	"topsinoty.com/lib/go/values"
)

type Rule struct {
	Role   string
	Target string
	Action string
}

func Check(rules []Rule, roles []string, target, action string) error {
	allows := func(rule Rule) bool {
		return rule.Action == action && slices.Contains(roles, rule.Role) && covers(rule.Target, target)
	}

	if !slices.ContainsFunc(rules, allows) {
		return values.Denied
	}

	return nil
}

func covers(scope, target string) bool {
	return scope == target ||
		strings.HasPrefix(scope, "/") && strings.HasPrefix(target, strings.TrimSuffix(scope, "/")+"/")
}
