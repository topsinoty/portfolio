package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func Test_k03_a_suspended_thread_is_never_dispatched_while_a_ready_peer_runs(t *testing.T) {
	machine := booted(t)
	held := machine.spawn()
	peer := machine.running()
	machine.platform.script[peer.thread] = yielding(3)
	machine.drain()

	if machine.platform.runs(held.thread) != 0 || machine.platform.runs(peer.thread) != 4 {
		t.Fatal(machine.platform.dispatched)
	}
}

func Test_k03_a_thread_that_uses_its_whole_budget_yields_to_ready_peers_but_never_starves(t *testing.T) {
	machine := booted(t)
	hog := machine.running()
	peer := machine.running()
	machine.platform.script[hog.thread] = []values.Dispatched{{Cause: values.Expired}, {Cause: values.Yield}}
	machine.platform.script[peer.thread] = yielding(20)

	for range 18 {
		machine.step()
	}

	want := append([]string{hog.thread}, slices.Repeat([]string{peer.thread}, 16)...)
	machine.same(machine.platform.dispatched, append(want, hog.thread))
}

func Test_k03_a_thread_is_running_waiting_or_ready_as_its_facts_say(t *testing.T) {
	machine := booted(t)
	provider := machine.serving()
	_, first := machine.invoke(provider, "{}")
	_, second := machine.invoke(provider, "{}")
	machine.platform.script[first] = yielding(1)

	if machine.state(first) != values.Ready || machine.state(second) != values.Waiting {
		t.Fatal(machine.state(first), machine.state(second))
	}

	machine.platform.during = func(string) {
		if machine.state(first) != values.Running || machine.state(second) != values.Waiting {
			t.Fatal(machine.state(first), machine.state(second))
		}
	}
	machine.step()

	machine.platform.during = func(string) {}
	machine.step()

	if state := machine.state(second); state != values.Ready {
		t.Fatal(state)
	}
}

func Test_p04_each_dispatch_cause_is_honoured_and_only_exit_may_carry_a_code(t *testing.T) {
	machine := booted(t)
	kept := machine.running()
	misplaced := machine.running()
	faulted := machine.running()
	lost := machine.running()

	machine.platform.script[kept.thread] = []values.Dispatched{
		{Cause: values.Yield},
		{Cause: values.Expired},
		{Cause: values.Exit, Code: coded(7)},
	}
	machine.platform.script[misplaced.thread] = []values.Dispatched{{Cause: values.Yield, Code: coded(3)}}
	machine.platform.script[faulted.thread] = []values.Dispatched{{Cause: values.Fault}}
	machine.platform.script[lost.thread] = []values.Dispatched{{Cause: values.Trap}}
	machine.drain()

	if runs := machine.platform.runs(kept.thread); runs != 3 {
		t.Fatal(machine.platform.dispatched)
	}

	_, err := machine.Wait(kept.id)
	machine.expect(err, "BUSY")
	machine.ends(values.Faulted, misplaced, faulted, lost)
}
