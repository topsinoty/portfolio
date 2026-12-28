//go:build tinygo.wasm

package main

import (
	_ "embed"

	"go.bytecodealliance.org/cm"
	"topsinoty.com/modules/authorization/build/gen/os/authorization/authorization"
	"topsinoty.com/modules/authorization/build/gen/os/kernel/kernel"
	"topsinoty.com/modules/authorization/build/gen/os/process/process"
	"topsinoty.com/modules/authorization/build/gen/os/types/types"
	"topsinoty.com/modules/contracts"
)

//go:embed rules.toml
var source string

type (
	requested = cm.Result[authorization.RequestOutputShape, authorization.RequestOutput, types.Error]
	withdrawn = cm.Result[types.Error, struct{}, types.Error]
)

var issued = map[types.ID]types.ID{}

func refusal(reason types.Reason) types.Error {
	return types.ErrorRejected(types.Rejected{Reason: reason})
}

func request(right types.Right) requested {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[requested](*failure)
	}
	caller := origin.OK().Process
	approved, sound := rules(source)
	if !sound {
		return cm.Err[requested](refusal(types.ReasonInvalid))
	}
	if right.Subject != caller {
		return cm.Err[requested](refusal(types.ReasonDenied))
	}
	if !approved[approval{target: string(right.Target), action: string(right.Action)}] {
		return cm.OK[requested](authorization.RequestOutput{Allowed: false, Grant: cm.None[types.ID]()})
	}
	made := kernel.Grant(right)
	if failure := made.Err(); failure != nil {
		return cm.Err[requested](*failure)
	}
	grant := *made.OK()
	issued[grant] = caller
	return cm.OK[requested](authorization.RequestOutput{Allowed: true, Grant: cm.Some(grant)})
}

func withdraw(grant types.ID) withdrawn {
	origin := process.Origin()
	if failure := origin.Err(); failure != nil {
		return cm.Err[withdrawn](*failure)
	}
	subject, found := issued[grant]
	if !found {
		return cm.Err[withdrawn](refusal(types.ReasonMissing))
	}
	if subject != origin.OK().Process {
		return cm.Err[withdrawn](refusal(types.ReasonDenied))
	}
	revoked := kernel.Revoke(grant)
	if failure := revoked.Err(); failure != nil {
		return revoked
	}
	delete(issued, grant)
	return cm.OK[withdrawn](struct{}{})
}

func init() {
	authorization.Exports.Request = contracts.Serve1(request)
	authorization.Exports.Withdraw = contracts.Serve1(withdraw)
}
