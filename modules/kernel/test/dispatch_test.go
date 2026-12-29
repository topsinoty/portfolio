package kernel_test

import (
	"slices"
	"strconv"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_p04_each_dispatch_cause_is_honoured_and_only_exit_may_carry_a_code(t *testing.T) {
	machine, platform := booted(t), scripted()
	scripts := [][]values.Dispatched{
		{{Cause: values.Yield}, {Cause: values.Expired}, {Cause: values.Exit, Code: coded(7)}},
		{{Cause: values.Yield, Code: coded(3)}},
		{{Cause: values.Fault}},
	}

	var processes, threads []string

	for _, script := range scripts {
		process := spawn(t, machine, platform)
		thread := initial(machine, process)
		platform.script[thread] = script

		test.Expect(t, current(machine).Resume(kernel.Loader, process), "ok")
		processes, threads = append(processes, process), append(threads, thread)
	}

	drain(machine, platform)

	if count(platform.dispatched, threads[0]) != 3 {
		t.Fatal(platform.dispatched)
	}

	if code := current(machine).Processes[processes[0]].LastCode; code == nil || *code != 7 {
		t.Fatal(code)
	}

	if ended, _ := current(machine).Wait(kernel.Loader, processes[0]); ended != nil {
		t.Fatal(ended)
	}

	for _, process := range processes[1:] {
		ended, _ := current(machine).Wait(kernel.Loader, process)

		if ended == nil || ended.End != values.Faulted || ended.Code != nil {
			t.Fatal(process, ended)
		}
	}
}

func Test_q04_an_expired_queued_call_is_cancelled_unrun_a_running_one_is_unknown_and_no_late_result_crosses(
	t *testing.T,
) {
	machine, platform := booted(t), scripted()
	provider := ready(t, machine, platform)
	baseline := current(machine).LiveThreads()
	running, runningHandler := invoke(machine, platform, provider, `{"n":1}`)
	platform.script[runningHandler] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}}

	platform.results[runningHandler] = []byte(`{"ok":{"n":1}}`)
	_, failure := current(machine).Turn(platform)

	if failure.Failed || !slices.Contains(platform.dispatched, runningHandler) {
		t.Fatal(failure, platform.dispatched)
	}

	test.Expect(t, current(machine).Abandon(running), "UNKNOWN")

	var queued, queuedHandlers []string

	for round := range 2 * limits().Threads {
		call, handler := invoke(machine, platform, provider, `{"n":`+strconv.Itoa(round)+`}`)

		if handler == "" {
			t.Fatal(round)
		}

		test.Expect(t, current(machine).Abandon(call), "CANCELLED")
		queued, queuedHandlers = append(queued, call), append(queuedHandlers, handler)
	}

	next, nextHandler := invoke(machine, platform, provider, `{"n":9}`)
	platform.results[nextHandler] = []byte(`{"ok":{"n":9}}`)
	drain(machine, platform)

	if result, found := current(machine).Take(next); !found || string(result) != `{"ok":{"n":9}}` {
		t.Fatal(string(result))
	}

	if _, found := current(machine).Take(running); found {
		t.Fatal(running)
	}

	for index, call := range queued {
		_, found := current(machine).Take(call)

		if found || slices.Contains(platform.dispatched, queuedHandlers[index]) {
			t.Fatal(call)
		}
	}

	if current(machine).LiveThreads() != baseline || len(current(machine).Calls) != 0 {
		t.Fatal(current(machine).LiveThreads(), baseline, current(machine).Calls)
	}
}
