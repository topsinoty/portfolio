package kernel_test

import (
	"slices"
	"strconv"
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/core"
)

func Test_i04_q01_a_granted_operation_reaches_the_provider_and_a_sibling_does_not(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.platform.trap(consumer.thread, "echo", "Shout", "{}")
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.drain()

	machine.same(machine.platform.answered[consumer.thread], []string{denied, done})

	if entries := machine.platform.entries; len(entries) != 1 || entries[0].entry != "demo#Say" ||
		entries[0].domain != provider.domain {
		t.Fatal(entries)
	}
}

func Test_q01_closing_one_alias_leaves_a_queued_call_through_another(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.link(consumer, provider.id, "other", "demo#Echo")
	machine.expect(machine.Suspend(provider.id), "ok")
	machine.platform.trap(consumer.thread, "other", "Say", "{}")
	machine.drain()

	machine.expect(machine.Unlink(consumer.id, "echo"), "ok")
	machine.expect(machine.Resume(provider.id), "ok")
	machine.drain()
	machine.same(machine.platform.answered[consumer.thread], []string{done})
}

func Test_q01_an_alias_is_linked_once_and_only_between_live_processes(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	contract := values.Contract{Service: "demo#Echo", Version: "1", Pin: "sha256:0"}
	machine.expect(machine.Link(consumer.id, provider.id, "echo", contract), "CONFLICT")
	machine.expect(machine.Link(consumer.id, "e1:process:absent", "new", contract), "MISSING")
	machine.expect(machine.Link("e1:process:absent", provider.id, "new", contract), "MISSING")
}

func Test_q02_calls_that_wait_together_run_in_the_order_they_were_admitted(t *testing.T) {
	machine := booted(t)
	provider := machine.serving()

	for range 60 {
		machine.expect(machine.Suspend(provider.id), "ok")
		_, first := machine.invoke(provider, "{}")
		_, second := machine.invoke(provider, "{}")
		machine.expect(machine.Resume(provider.id), "ok")
		machine.platform.dispatched = nil
		machine.drain()
		machine.same(machine.platform.dispatched, []string{first, second})
	}
}

func Test_q02_each_call_is_delivered_once_in_order_and_gets_only_its_own_result(t *testing.T) {
	machine := booted(t)
	slow := machine.serving()
	fast := machine.serving()
	first, firstHandler := machine.invoke(slow, `{"n":1}`)
	second, secondHandler := machine.invoke(fast, `{"n":2}`)
	queued, queuedHandler := machine.invoke(slow, `{"n":3}`)
	handlers := []string{firstHandler, secondHandler, queuedHandler}
	machine.platform.script[firstHandler] = yielding(2)

	for index, handler := range handlers {
		machine.platform.results[handler] = `{"ok":{"n":` + strconv.Itoa(index+1) + `}}`
	}

	machine.platform.dispatched = nil
	machine.drain()

	lastAt := func(thread string) int {
		last := -1

		for index, found := range machine.platform.dispatched {
			if found == thread {
				last = index
			}
		}

		return last
	}

	if lastAt(secondHandler) >= lastAt(firstHandler) ||
		lastAt(firstHandler) >= slices.Index(machine.platform.dispatched, queuedHandler) {
		t.Fatal(machine.platform.dispatched)
	}

	for _, handler := range handlers {
		if entered := len(machine.platform.entriesOf(handler)); entered != 1 {
			t.Fatal(handler, entered)
		}
	}

	for index, call := range []string{second, first, queued} {
		outcome, found := machine.Take(call)
		want := []string{`{"ok":{"n":2}}`, `{"ok":{"n":1}}`, `{"ok":{"n":3}}`}[index]

		if !found || string(outcome) != want {
			t.Fatal(call, string(outcome))
		}

		if _, again := machine.Take(call); again {
			t.Fatal(call)
		}
	}
}

func Test_q03_an_oversized_payload_is_rejected_before_any_effect(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	oversized := strings.Repeat("x", 257)
	machine.platform.trap(consumer.thread, "echo", "Say", oversized)
	machine.drain()

	_, err := machine.Invoke(provider.id, core.Request{Service: "demo#Echo", Payload: []byte(oversized)})
	machine.expect(err, "EXHAUSTED")
	machine.same(machine.platform.answered[consumer.thread], []string{exhausted})

	if len(machine.platform.entries) > 0 {
		t.Fatal(machine.platform.entries)
	}
}

func Test_q03_a_full_provider_queue_is_busy(t *testing.T) {
	machine := booted(t)
	consumer, provider, _ := machine.linked()
	machine.drain()
	machine.expect(machine.Suspend(provider.id), "ok")
	machine.invoke(provider, "{}")
	machine.invoke(provider, "{}")

	machine.same([]string{machine.ask(consumer, "echo", "Say", "{}")}, []string{busy})
}

func Test_q03_the_epoch_admits_no_more_calls_of_processes_than_its_capacity(t *testing.T) {
	narrow := capacity()
	narrow.OutstandingCalls = 1
	machine := bootedWith(t, narrow)
	first := machine.asking(core.LoaderProvider)
	machine.drain()

	if _, waiting := machine.Receive(); !waiting {
		t.Fatal("no call waits for the loader")
	}

	second := machine.asking(core.LoaderProvider)
	machine.drain()

	machine.same(machine.platform.answered[first.thread], nil)
	machine.same(machine.platform.answered[second.thread], []string{busy})
	machine.invoke(second, "{}")
}

func Test_q04_an_expired_queued_call_is_cancelled_unrun_a_running_one_is_unknown_and_no_late_result_crosses(
	t *testing.T,
) {
	machine := booted(t)
	provider := machine.serving()
	running, handler := machine.invoke(provider, `{"n":1}`)
	machine.platform.script[handler] = yielding(2)
	machine.platform.results[handler] = `{"ok":{"n":1}}`
	machine.stepUntilEntered(handler)
	machine.expect(machine.Abandon(running), "UNKNOWN")
	machine.expect(machine.Abandon(running), "TIMEOUT")

	for range 2 * limits().Threads {
		call, queued := machine.invoke(provider, "{}")
		machine.expect(machine.Abandon(call), "CANCELLED")

		if _, found := machine.Take(call); found || machine.platform.runs(queued) > 0 {
			t.Fatal(call)
		}
	}

	next, nextHandler := machine.invoke(provider, `{"n":9}`)
	machine.platform.results[nextHandler] = `{"ok":{"n":9}}`
	machine.drain()

	if outcome, found := machine.Take(next); !found || string(outcome) != `{"ok":{"n":9}}` {
		t.Fatal(string(outcome))
	}

	if _, found := machine.Take(running); found {
		t.Fatal(running)
	}

	for _, want := range []string{"ok", "ok", "EXHAUSTED"} {
		_, err := machine.ForkThread(provider.id, "work")
		machine.expect(err, want)
	}
}

func Test_q02_q04_a_provider_finishes_a_call_its_caller_gave_up_before_it_enters_the_next(t *testing.T) {
	machine := booted(t)
	provider := machine.serving()
	machine.privileged(provider, processService)
	slow, running := machine.invoke(provider, "{}")
	machine.platform.script[running] = yielding(1)
	machine.platform.trap(running, processService, "Origin", "{}")
	machine.platform.script[running] = append(machine.platform.script[running], yielding(1)...)
	machine.step()
	machine.expect(machine.Abandon(slow), "UNKNOWN")

	next, queued := machine.invoke(provider, "{}")
	machine.platform.dispatched = nil
	machine.drain()

	machine.same(machine.platform.dispatched, []string{running, running, running, queued})
	machine.same(
		machine.platform.answered[running],
		[]string{`{"ok":{"process":"controller","roles":[],"tick":1}}`},
	)

	if _, found := machine.Take(slow); found {
		t.Fatal("a late result was kept")
	}

	if _, found := machine.Take(next); !found {
		t.Fatal("the next call has no result")
	}
}

func Test_s12_a_linked_and_granted_call_reaches_the_facility_and_an_ungranted_one_does_not(t *testing.T) {
	machine := booted(t)
	driver := machine.running()
	machine.grant(driver, "demo#Screen", "Show")
	machine.link(driver, core.PlatformProvider, "screen", "demo#Screen")
	machine.platform.trap(driver.thread, "screen", "Show", `{"windows":[]}`)
	machine.platform.trap(driver.thread, "screen", "Clear", "{}")
	machine.drain()

	want := []access{{facility: "demo#Screen", operation: "Show", payload: `{"windows":[]}`}}

	if !slices.Equal(machine.platform.accessed, want) {
		t.Fatal(machine.platform.accessed)
	}

	machine.same(machine.platform.answered[driver.thread], []string{`{"ok":{}}`, denied})
}

func Test_l03_f07_an_absent_provider_is_missing_only_to_an_authorized_caller_and_other_links_still_work(
	t *testing.T,
) {
	machine := booted(t)
	consumer, _, _ := machine.linked()
	machine.grant(consumer, "demo#Screen", "Show")
	machine.link(consumer, core.AbsentProvider, "screen", "demo#Screen")
	machine.platform.trap(consumer.thread, "screen", "Show", "{}")
	machine.platform.trap(consumer.thread, "echo", "Say", "{}")
	machine.platform.trap(consumer.thread, "screen", "Clear", "{}")
	machine.platform.trap(consumer.thread, "undeclared", "Show", "{}")
	machine.drain()

	machine.same(machine.platform.answered[consumer.thread], []string{missing, done, denied, denied})
}
