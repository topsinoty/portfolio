package kernel_test

import (
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func (machine *machine) held(consumer started) string {
	machine.t.Helper()
	machine.platform.trap(consumer.thread, "echo", "Say", `{"n":1}`)
	machine.stepUntil(func() bool { return len(machine.platform.entries) > 0 })

	handler := machine.lastEntered()
	machine.platform.script[handler] = yielding(2)
	machine.platform.results[handler] = `{"ok":{"n":1}}`

	return handler
}

func Test_l09_a_call_admitted_before_cutover_drains_on_the_old_provider_and_a_later_call_runs_on_the_successor(
	t *testing.T,
) {
	machine := booted(t)
	consumer, old, _ := machine.linked()
	successor := machine.running()
	held := machine.held(consumer)
	machine.expect(machine.Retarget(old.id, successor.id), "ok")

	second, err := machine.ForkThread(consumer.id, "demo#Run")
	machine.expect(err, "ok")
	machine.platform.trap(second, "echo", "Say", `{"n":2}`)
	machine.stepUntil(func() bool { return len(machine.platform.entries) > 2 })

	later := machine.lastEntered()
	machine.platform.results[later] = `{"ok":{"n":2}}`

	if from, to := machine.platform.entriesOf(held)[0], machine.platform.entriesOf(later)[0]; from.domain != old.domain ||
		to.domain != successor.domain {
		t.Fatal(from, to)
	}

	machine.drain()
	machine.same(machine.platform.answered[consumer.thread], []string{`{"ok":{"n":1}}`})
	machine.same(machine.platform.answered[second], []string{`{"ok":{"n":2}}`})

	if runs := machine.platform.runs(held); runs != 3 {
		t.Fatal(runs)
	}
}

func Test_l07_l09_l10_a_withdrawn_provider_drains_its_admitted_call_and_a_later_call_is_missing(t *testing.T) {
	machine := booted(t)
	consumer, old, _ := machine.linked()
	lease, err := machine.Reserve(old.id, "display", 1)
	machine.expect(err, "ok")
	machine.held(consumer)
	machine.expect(machine.Retarget(old.id, values.AbsentProvider), "ok")

	machine.same([]string{machine.ask(consumer, "echo", "Say", "{}")}, []string{missing})
	machine.same(machine.platform.answered[consumer.thread], []string{`{"ok":{"n":1}}`})
	machine.ends(values.Killed, old)
	machine.expect(machine.Release(lease), "CLOSED")
}

func Test_l08_l09_retarget_is_busy_under_an_exclusive_lease_and_then_ends_the_old_provider(t *testing.T) {
	machine := booted(t)
	_, old, _ := machine.linked()
	successor := machine.spawn()
	lease, err := machine.Reserve(old.id, "display", 1)
	machine.expect(err, "ok")
	machine.expect(machine.Retarget(old.id, successor.id), "BUSY")
	machine.expect(machine.Release(lease), "ok")
	machine.expect(machine.Retarget(old.id, successor.id), "ok")
	machine.drain()

	machine.ends(values.Killed, old)
	machine.expect(machine.Retarget(old.id, successor.id), "MISSING")
	_, err = machine.Wait(successor.id)
	machine.expect(err, "BUSY")
}

func Test_l07_a_withdrawn_provider_ends_without_waiting_for_a_call_its_caller_gave_up(t *testing.T) {
	machine := booted(t)
	provider := machine.serving()
	hung, running := machine.invoke(provider, "{}")
	machine.platform.script[running] = yielding(100)
	machine.stepUntilEntered(running)
	machine.expect(machine.Abandon(hung), "UNKNOWN")
	machine.expect(machine.Retarget(provider.id, values.AbsentProvider), "ok")
	machine.step()

	machine.ends(values.Killed, provider)
}
