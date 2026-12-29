package kernel_test

import (
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func say(t *testing.T, handler values.Dispatched, result string) (*machine, started, started) {
	t.Helper()
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.stepUntil(func() bool { return len(machine.platform.entries) > 0 })
	machine.platform.script[machine.lastEntered()] = []values.Dispatched{handler}
	machine.platform.results[machine.lastEntered()] = result
	machine.drain()

	return machine, consumer, provider
}

func Test_q05_f08_a_modeled_error_malformed_output_and_provider_death_are_three_single_outcomes(
	t *testing.T,
) {
	exit := values.Dispatched{Cause: values.Exit, Code: coded(0)}
	machine, consumer, provider := say(t, exit, denied)
	machine.same(machine.platform.answered[consumer.thread], []string{denied})
	_, err := machine.Wait(provider.id)
	machine.expect(err, "BUSY")

	cases := []struct {
		handler values.Dispatched
		result  string
		want    string
	}{
		{handler: exit, result: `{"result":1}`, want: failed},
		{handler: values.Dispatched{Cause: values.Fault}, want: unknown},
	}

	for _, found := range cases {
		machine, consumer, provider := say(t, found.handler, found.result)
		machine.same(machine.platform.answered[consumer.thread], []string{found.want})
		machine.ends(values.Faulted, provider)
	}
}

func Test_q06_calls_to_a_faulted_provider_end_unknown_after_delivery(t *testing.T) {
	machine, consumer, provider := say(t, values.Dispatched{Cause: values.Fault}, "")
	machine.same(machine.platform.answered[consumer.thread], []string{unknown})
	machine.ends(values.Faulted, provider)
}

func Test_q06_a_call_to_a_provider_that_ends_before_delivery_is_closed(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.expect(machine.Suspend(provider.id), "ok")
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.drain()
	machine.expect(machine.Kill(provider.id), "ok")

	machine.same(machine.platform.answered[consumer.thread], []string{closed})
}

func Test_f08_a_result_lost_after_the_handler_ran_is_unknown_and_its_provider_faulted(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.stepUntil(func() bool { return len(machine.platform.entries) > 0 })
	machine.platform.silent = machine.lastEntered()
	machine.drain()

	machine.same(machine.platform.answered[consumer.thread], []string{unknown})
	machine.ends(values.Faulted, provider)
}

func Test_q06_the_next_call_runs_when_the_caller_of_the_first_one_ends(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.stepUntilEntered(provider.thread)
	machine.expect(machine.Suspend(provider.id), "ok")
	machine.stepUntil(func() bool { return len(machine.platform.entries) > 0 })

	next, _ := machine.invoke(provider, "{}")
	machine.expect(machine.Resume(provider.id), "ok")
	machine.expect(machine.Kill(consumer.id), "ok")
	machine.drain()

	if _, found := machine.Take(next); !found {
		t.Fatal("the next call never ran")
	}
}

func Test_l07_a_delivered_call_keeps_its_origin_and_its_provider_when_the_caller_ends(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.privileged(provider, processService)
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.stepUntil(func() bool { return len(machine.platform.entries) > 0 })

	handler := machine.lastEntered()
	machine.platform.script[handler] = yielding(1)
	machine.platform.trap(handler, processService, "Origin", "{}")
	machine.stepUntilEntered(handler)
	machine.expect(machine.Kill(consumer.id), "ok")
	machine.drain()

	machine.same(
		machine.platform.answered[handler],
		[]string{`{"ok":{"process":"` + consumer.id + `","roles":["demo"],"tick":1}}`},
	)
	_, err := machine.Wait(provider.id)
	machine.expect(err, "BUSY")
}

func Test_l10_a_call_to_a_provider_that_died_is_missing_and_its_link_ends_with_the_consumer(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.platform.script[provider.thread] = []values.Dispatched{{Cause: values.Fault}}
	machine.stepUntilEntered(provider.thread)
	machine.ends(values.Faulted, provider)

	machine.same([]string{machine.ask(consumer, "echo", "Say", "{}")}, []string{missing})
	machine.expect(machine.Kill(consumer.id), "ok")
	machine.expect(machine.Unlink(consumer.id, "echo"), "MISSING")
}
