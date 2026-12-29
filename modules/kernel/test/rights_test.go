package kernel_test

import (
	"fmt"
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func quoted(name, value string) string {
	return fmt.Sprintf(`{%q:%q}`, name, value)
}

func rightTo(subject, target, action string) string {
	return fmt.Sprintf(`{"right":{"subject":%q,"target":%q,"action":%q}}`, subject, target, action)
}

func reservation(process string) string {
	return fmt.Sprintf(`{"process":%q,"resource":"memory","amount":1}`, process)
}

func (machine *machine) privileged(process started, services ...string) {
	machine.t.Helper()

	for _, service := range services {
		machine.link(process, values.KernelProvider, service, service)

		for _, operation := range privileged[service] {
			machine.grant(process, service, operation)
		}
	}
}

func Test_f07_an_unauthorized_caller_learns_nothing_about_whether_a_target_exists(t *testing.T) {
	machine := booted(t)
	outsider := machine.running()
	machine.link(outsider, values.KernelProvider, processService, processService)
	machine.link(outsider, values.KernelProvider, kernelService, kernelService)
	target := machine.spawn()
	grant := machine.grant(target, "demo#Echo", "Say")

	for _, name := range []string{target.id, "e1:process:absent"} {
		asked := map[string]string{
			"Kill":       quoted("process", name),
			"Suspend":    quoted("target", name),
			"Resume":     quoted("target", name),
			"Wait":       quoted("process", name),
			"Inspect":    quoted("target", name),
			"ForkThread": fmt.Sprintf(`{"process":%q,"entry":"work"}`, name),
		}

		for operation, payload := range asked {
			machine.same([]string{machine.ask(outsider, processService, operation, payload)}, []string{denied})
		}

		for operation, payload := range map[string]string{
			"Grant":   rightTo(name, "demo#Echo", "Say"),
			"Reserve": reservation(name),
		} {
			machine.same([]string{machine.ask(outsider, kernelService, operation, payload)}, []string{denied})
		}
	}

	for _, name := range []string{grant, "e1:grant:absent"} {
		answer := machine.ask(outsider, kernelService, "Revoke", quoted("grant", name))
		machine.same([]string{answer}, []string{denied})
	}

	machine.grant(outsider, kernelService, "Reserve")
	machine.grant(outsider, kernelService, "Revoke")

	for _, name := range []string{target.id, "e1:process:absent"} {
		answer := machine.ask(outsider, kernelService, "Reserve", reservation(name))
		machine.same([]string{answer}, []string{denied})
	}

	for _, name := range []string{grant, "e1:grant:absent"} {
		answer := machine.ask(outsider, kernelService, "Revoke", quoted("grant", name))
		machine.same([]string{answer}, []string{denied})
	}

	if state := machine.state(target.id); state != values.Suspended {
		t.Fatal(state)
	}
}

func Test_f05_an_ordinary_module_is_denied_every_privileged_entry_to_spawning_linking_grants_dispatch_and_the_epoch(
	t *testing.T,
) {
	machine := booted(t)
	ordinary := machine.running()
	machine.privileged(ordinary, processService, kernelService)
	target := machine.spawn()
	lease, err := machine.Reserve(target.id, values.Memory, 10)
	machine.expect(err, "ok")

	entries := []string{
		"Initialize", "Link", "Unlink", "Retarget", "Stage", "Invoke",
		"Take", "Abandon", "Receive", "Answer", "Forward", "Run", "Halt",
	}

	for _, operation := range entries {
		machine.same([]string{machine.ask(ordinary, kernelService, operation, "{}")}, []string{denied})
	}

	machine.same(
		[]string{
			machine.ask(ordinary, processService, "Spawn", `{"module":"module"}`),
			machine.ask(ordinary, kernelService, "Reserve", reservation(target.id)),
			machine.ask(ordinary, kernelService, "Release", quoted("lease", lease)),
		},
		[]string{denied, denied, denied},
	)
	machine.expect(machine.Release(lease), "ok")

	if state := machine.state(target.id); state != values.Suspended {
		t.Fatal(state)
	}
}

func Test_i03_a_module_cannot_grant_itself_and_no_grant_exceeds_declared_needs(t *testing.T) {
	machine := booted(t)
	process := machine.running()
	machine.privileged(process, kernelService)
	other := machine.spawn()
	own := machine.grant(process, "demo#Echo", "Shout")

	machine.same(
		[]string{
			machine.ask(process, kernelService, "Grant", rightTo(process.id, "demo#Echo", "Say")),
			machine.ask(process, kernelService, "Grant", rightTo(other.id, kernelService, "Grant")),
			machine.ask(process, kernelService, "Grant", rightTo(other.id, "demo#Echo", "Delete")),
			machine.ask(process, kernelService, "Grant", rightTo("e1:process:absent", "demo#Echo", "Say")),
			machine.ask(process, kernelService, "Revoke", quoted("grant", own)),
			machine.ask(process, kernelService, "Revoke", quoted("grant", "e1:grant:absent")),
		},
		[]string{denied, denied, denied, missing, denied, missing},
	)

	for _, wider := range []values.Right{
		{Subject: other.id, Target: "demo#Echo", Action: "Delete"},
		{Subject: other.id, Target: "os.files#Files", Action: "Read"},
	} {
		_, err := machine.Grant(wider)
		machine.expect(err, "DENIED")
	}

	machine.expect(machine.Revoke(own), "ok")
	machine.expect(machine.Revoke(own), "MISSING")
}

func Test_i03_k05_a_process_with_the_right_acts_on_others_and_is_refused_waiting_on_itself(t *testing.T) {
	machine := booted(t)
	process := machine.running()
	machine.privileged(process, processService, kernelService)
	other := machine.running()

	machine.same(
		[]string{
			machine.ask(process, processService, "Wait", quoted("process", process.id)),
			machine.ask(process, processService, "Wait", quoted("process", other.id)),
			machine.ask(process, processService, "Suspend", quoted("target", other.id)),
			machine.ask(process, processService, "Inspect", quoted("target", other.id)),
			machine.ask(process, processService, "Resume", quoted("target", other.id)),
			machine.ask(process, processService, "Kill", quoted("process", other.id)),
			machine.ask(process, processService, "Wait", quoted("process", other.id)),
			machine.ask(process, processService, "Yield", "{}"),
			machine.ask(process, processService, "Origin", "{}"),
			machine.ask(process, kernelService, "Release", quoted("lease", "e1:lease:absent")),
			machine.ask(process, processService, "Inspect", "{"),
		},
		[]string{
			conflict,
			busy,
			`{"ok":{}}`,
			`{"ok":{"state":"SUSPENDED"}}`,
			`{"ok":{}}`,
			`{"ok":{}}`,
			`{"ok":{"code":null,"end":"KILLED"}}`,
			`{"ok":{}}`,
			missing,
			closed,
			invalid,
		},
	)

	for answer, created := range map[string]string{
		machine.ask(process, kernelService, "Reserve", reservation(process.id)): `{"ok":{"lease":"e1:lease:`,
		machine.ask(
			process,
			processService,
			"ForkThread",
			fmt.Sprintf(`{"process":%q,"entry":"work"}`, process.id),
		): `{"ok":{"thread":"e1:thread:`,
	} {
		if !strings.HasPrefix(answer, created) {
			t.Fatal(answer, created)
		}
	}
}

func Test_i04_the_kernel_answers_only_its_own_two_services(t *testing.T) {
	machine := booted(t)
	process := machine.running()
	machine.link(process, values.KernelProvider, "echo", "demo#Echo")
	machine.grant(process, "demo#Echo", "Say")

	machine.same([]string{machine.ask(process, "echo", "Say", "{}")}, []string{denied})
}

func Test_i05_revoke_closes_the_link_before_it_returns(t *testing.T) {
	machine := booted(t)
	consumer, _, grant := machine.linked()
	machine.expect(machine.Revoke(grant), "ok")
	machine.expect(machine.Unlink(consumer.id, "echo"), "MISSING")
}

func Test_i05_revoking_one_operation_withdraws_its_queued_call_and_leaves_its_sibling(t *testing.T) {
	machine := booted(t)
	consumer, provider, grant := machine.linked()
	machine.grant(consumer, "demo#Echo", "Shout")
	machine.expect(machine.Suspend(provider.id), "ok")
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.platform.trap(consumer.thread, "echo", "Shout", "{}")
	machine.drain()
	machine.expect(machine.Revoke(grant), "ok")
	machine.expect(machine.Resume(provider.id), "ok")
	machine.drain()

	machine.same(machine.platform.answered[consumer.thread], []string{closed, done})
}

func Test_i05_revoking_from_a_process_that_ends_meanwhile_closes_every_link_it_had(t *testing.T) {
	machine := booted(t)
	consumer, provider, grant := machine.linked()
	machine.link(consumer, provider.id, "second", "demo#Echo")
	machine.expect(machine.Suspend(provider.id), "ok")
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.drain()
	machine.platform.severed = consumer.domain
	machine.expect(machine.Revoke(grant), "ok")

	machine.expect(machine.Unlink(consumer.id, "echo"), "MISSING")
	machine.expect(machine.Unlink(consumer.id, "second"), "MISSING")
	machine.ends(values.Faulted, consumer)
}

func Test_i07_a_restarted_module_inherits_no_authority_from_its_old_identity(t *testing.T) {
	machine := booted(t)
	old, provider, grant := machine.linked()
	machine.expect(machine.Kill(old.id), "ok")
	machine.expect(machine.Revoke(grant), "MISSING")

	fresh := machine.running()
	machine.link(fresh, provider.id, "echo", "demo#Echo")
	machine.same([]string{machine.ask(fresh, "echo", "Say", "{}")}, []string{denied})

	_, err := machine.Grant(values.Right{Subject: old.id, Target: "demo#Echo", Action: "Say"})
	machine.expect(err, "MISSING")
}
