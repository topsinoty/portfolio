package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"slices"
	"testing"
)

func admitted(kernel *Kernel, platform Platform, caller string) string {
	for {
		turn, failure := kernel.current().Turn(platform)
		if failure.Failed || turn.Idle {
			return ""
		}
		for _, id := range ordered(kernel.current().Calls) {
			if call := kernel.current().Calls[id]; call.CallerThread == caller && call.Handler != "" {
				return call.Handler
			}
		}
	}
}

func Test_l09_a_call_admitted_before_cutover_drains_on_the_old_provider_and_a_later_call_runs_on_the_successor(t *testing.T) {
	kernel, platform := booted(t), scripted()
	consumer, old, _ := linked(t, kernel, platform)
	successor := spawn(t, kernel, platform)
	expect(t, kernel.current().Resume(Loader, successor), "ok")
	first := kernel.initial(consumer)
	platform.script[first] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[first] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte(`{"n":1}`)}}
	held := admitted(kernel, platform, first)
	platform.script[held] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}}
	platform.results[held] = []byte(`{"ok":{"n":1}}`)
	expect(t, kernel.current().Retarget(Caller{Process: consumer}, old, successor), "DENIED")
	expect(t, kernel.current().Retarget(Loader, old, successor), "ok")
	second, _ := kernel.current().ForkThread(Loader, consumer, "demo#Run", []byte("{}"), platform)
	platform.script[second] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[second] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte(`{"n":2}`)}}
	later := admitted(kernel, platform, second)
	platform.results[later] = []byte(`{"ok":{"n":2}}`)
	drain(kernel, platform)
	if kernel.current().Threads[held].Process != old || kernel.current().Threads[later].Process != successor {
		t.Fatal(held, later)
	}
	if got := platform.answers(first); !slices.Equal(got, []string{`{"ok":{"n":1}}`}) {
		t.Fatal(got)
	}
	if got := platform.answers(second); !slices.Equal(got, []string{`{"ok":{"n":2}}`}) {
		t.Fatal(got)
	}
	runs := 0
	for _, thread := range platform.dispatched {
		if thread == held {
			runs++
		}
	}
	if runs < 3 {
		t.Fatal(runs)
	}
}
