package kernel_test

import (
	"maps"
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func admitted(machine *kernel.Kernel, platform kernel.Platform, caller string) string {
	for {
		turn, failure := current(machine).Turn(platform)

		if failure.Failed || turn.Idle {
			return ""
		}

		for _, id := range slices.Sorted(maps.Keys(current(machine).Calls)) {
			if call := current(machine).Calls[id]; call.CallerThread == caller && call.Handler != "" {
				return call.Handler
			}
		}
	}
}

func Test_l09_a_call_admitted_before_cutover_drains_on_the_old_provider_and_a_later_call_runs_on_the_successor(
	t *testing.T,
) {
	machine, platform := booted(t), scripted()
	consumer, old, _ := linked(t, machine, platform)
	successor := spawn(t, machine, platform)
	test.Expect(t, current(machine).Resume(kernel.Loader, successor), "ok")
	first := initial(machine, consumer)
	platform.script[first] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[first] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte(`{"n":1}`)}}
	held := admitted(machine, platform, first)
	platform.script[held] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}}
	platform.results[held] = []byte(`{"ok":{"n":1}}`)

	test.Expect(t, current(machine).Retarget(kernel.Caller{Process: consumer}, old, successor), "DENIED")
	test.Expect(t, current(machine).Retarget(kernel.Loader, old, successor), "ok")
	second, _ := current(machine).ForkThread(kernel.Loader, consumer, "demo#Run", []byte("{}"), platform)
	platform.script[second] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[second] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte(`{"n":2}`)}}
	later := admitted(machine, platform, second)
	platform.results[later] = []byte(`{"ok":{"n":2}}`)
	drain(machine, platform)

	if current(machine).Threads[held].Process != old || current(machine).Threads[later].Process != successor {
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

func Test_l07_l09_l10_a_withdrawn_provider_drains_its_admitted_call_and_a_later_call_is_missing(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, old, _ := linked(t, machine, platform)
	_, failure := current(machine).Reserve(kernel.Loader, old, "display", 1)
	test.Expect(t, failure, "ok")

	first := initial(machine, consumer)
	platform.script[first] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[first] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte(`{"n":1}`)}}
	held := admitted(machine, platform, first)
	platform.script[held] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}}
	platform.results[held] = []byte(`{"ok":{"n":1}}`)

	test.Expect(t, current(machine).Retarget(kernel.Loader, old, values.AbsentProvider), "ok")

	second, _ := current(machine).ForkThread(kernel.Loader, consumer, "demo#Run", []byte("{}"), platform)
	platform.script[second] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[second] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte(`{"n":2}`)}}
	drain(machine, platform)

	if got := platform.answers(first); !slices.Equal(got, []string{`{"ok":{"n":1}}`}) {
		t.Fatal(got)
	}

	if got := platform.answers(second); !slices.Equal(got, []string{`{"err":{"rejected":{"reason":"MISSING"}}}`}) {
		t.Fatal(got)
	}

	if current(machine).Processes[old].End == nil || len(current(machine).Leases) > 0 {
		t.Fatal(current(machine).Processes[old], current(machine).Leases)
	}
}
