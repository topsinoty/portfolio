package kernel_test

import "testing"

const invalid = `{"err":{"rejected":{"reason":"INVALID"}}}`

func Test_every_kernel_operation_refuses_an_absent_argument_itself(t *testing.T) {
	machine := booted(t)
	process := machine.running()
	machine.privileged(process, processService, kernelService)

	for _, asked := range []struct {
		service   string
		operation string
		half      string
		want      string
	}{
		{processService, "Inspect", "{}", missing},
		{processService, "Suspend", "{}", missing},
		{processService, "Resume", "{}", missing},
		{processService, "Kill", "{}", missing},
		{processService, "Wait", "{}", missing},
		{processService, "ForkThread", `{"process":"p"}`, invalid},
		{kernelService, "Grant", `{"right":{"subject":"s","target":"t"}}`, missing},
		{kernelService, "Revoke", "{}", missing},
		{kernelService, "Reserve", `{"process":"p","resource":"r"}`, denied},
		{kernelService, "Release", "{}", closed},
	} {
		machine.same(
			[]string{
				machine.ask(process, asked.service, asked.operation, "{}"),
				machine.ask(process, asked.service, asked.operation, asked.half),
				machine.ask(process, asked.service, asked.operation, "{"),
			},
			[]string{asked.want, asked.want, invalid},
		)
	}
}
