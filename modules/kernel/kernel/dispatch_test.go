package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"slices"
	"strconv"
	"testing"
)

func Test_p04_each_dispatch_cause_is_honoured_and_only_exit_may_carry_a_code(t *testing.T) {
	kernel, platform := booted(t), scripted()
	scripts := [][]values.Dispatched{
		{{Cause: values.Yield}, {Cause: values.Expired}, {Cause: values.Exit, Code: coded(7)}},
		{{Cause: values.Yield, Code: coded(3)}},
		{{Cause: values.Fault}},
	}
	var processes, threads []string
	for _, script := range scripts {
		process := spawn(t, kernel, platform)
		thread := kernel.initial(process)
		platform.script[thread] = script
		expect(t, kernel.current().Resume(Loader, process), "ok")
		processes, threads = append(processes, process), append(threads, thread)
	}
	drain(kernel, platform)
	if count(platform.dispatched, threads[0]) != 3 {
		t.Fatal(platform.dispatched)
	}
	if code := kernel.current().Processes[processes[0]].LastCode; code == nil || *code != 7 {
		t.Fatal(code)
	}
	if ended, _ := kernel.current().Wait(Loader, processes[0]); ended != nil {
		t.Fatal(ended)
	}
	for _, process := range processes[1:] {
		ended, _ := kernel.current().Wait(Loader, process)
		if ended == nil || ended.End != values.Faulted || ended.Code != nil {
			t.Fatal(process, ended)
		}
	}
}

func Test_q04_an_expired_queued_call_is_cancelled_unrun_a_running_one_is_unknown_and_no_late_result_crosses(t *testing.T) {
	kernel, platform := booted(t), scripted()
	provider := ready(t, kernel, platform)
	baseline := kernel.current().LiveThreads()
	running, runningHandler := invoke(kernel, platform, provider, `{"n":1}`)
	platform.script[runningHandler] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}}
	platform.results[runningHandler] = []byte(`{"ok":{"n":1}}`)
	if _, failure := kernel.current().Turn(platform); failure.Failed || !slices.Contains(platform.dispatched, runningHandler) {
		t.Fatal(failure, platform.dispatched)
	}
	expect(t, kernel.current().Abandon(running), "UNKNOWN")
	var queued, queuedHandlers []string
	for round := range 2 * limits().Threads {
		call, handler := invoke(kernel, platform, provider, `{"n":`+strconv.Itoa(round)+`}`)
		if handler == "" {
			t.Fatal(round)
		}
		expect(t, kernel.current().Abandon(call), "CANCELLED")
		queued, queuedHandlers = append(queued, call), append(queuedHandlers, handler)
	}
	next, nextHandler := invoke(kernel, platform, provider, `{"n":9}`)
	platform.results[nextHandler] = []byte(`{"ok":{"n":9}}`)
	drain(kernel, platform)
	if result, found := kernel.current().Take(next); !found || string(result) != `{"ok":{"n":9}}` {
		t.Fatal(string(result))
	}
	if _, found := kernel.current().Take(running); found {
		t.Fatal(running)
	}
	for index, call := range queued {
		if _, found := kernel.current().Take(call); found || slices.Contains(platform.dispatched, queuedHandlers[index]) {
			t.Fatal(call)
		}
	}
	if kernel.current().LiveThreads() != baseline || len(kernel.current().Calls) != 0 {
		t.Fatal(kernel.current().LiveThreads(), baseline, kernel.current().Calls)
	}
}
