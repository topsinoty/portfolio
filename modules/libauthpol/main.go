package main

import (
	"topsinoty.com/lib/go/wire"
	"topsinoty.com/modules/libauthpol/core"
	"topsinoty.com/os/share/contracts/provide/policy"
	"topsinoty.com/os/share/contracts/types"
)

func init() {
	policy.Exports.Check = wire.Serve4(check)
}

func check(action types.ID, roles types.Ids, rules types.Rules, target types.ID) wire.Unit {
	given := wire.Each(rules.Slice(), func(rule types.Rule) core.Rule {
		return core.Rule{Role: string(rule.Role), Target: string(rule.Target), Action: string(rule.Action)}
	})

	return wire.Done(core.Check(given, wire.Names(roles), string(target), string(action)))
}

func main() {}
