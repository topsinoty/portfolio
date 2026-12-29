package kernel_test

import (
	"bytes"
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_k01_spawn_creates_fresh_identities_that_do_not_run_early(t *testing.T) {
	machine, platform := booted(t), scripted()

	first, second := spawn(t, machine, platform), spawn(t, machine, platform)

	if first == second {
		t.Fatal(first)
	}

	drain(machine, platform)

	if len(platform.dispatched) > 0 {
		t.Fatal(platform.dispatched)
	}

	if state, _ := current(machine).Inspect(first); state != values.Suspended {
		t.Fatal(state)
	}

	_, failure := current(machine).Spawn(kernel.Caller{Process: first}, "module", platform)
	test.Expect(t, failure, "DENIED")
}

func Test_k02_fork_thread_obeys_the_owner_limit_including_its_initial_thread(t *testing.T) {
	machine, platform := booted(t), scripted()
	process := spawn(t, machine, platform)

	caller := kernel.Caller{Process: process}

	for _, want := range []string{"ok", "ok", "EXHAUSTED"} {
		_, failure := current(machine).ForkThread(caller, process, "work", []byte("{}"), platform)
		test.Expect(t, failure, want)
	}
}

func Test_k04_child_suspension_survives_parent_resume(t *testing.T) {
	machine, platform := booted(t), scripted()
	process := spawn(t, machine, platform)
	caller := kernel.Caller{Process: process}
	thread, _ := current(machine).ForkThread(kernel.Loader, process, "work", []byte("{}"), platform)
	test.Expect(t, current(machine).Suspend(caller, thread), "ok")
	test.Expect(t, current(machine).Suspend(caller, thread), "ok")
	test.Expect(t, current(machine).Resume(kernel.Loader, process), "ok")

	if state, _ := current(machine).Inspect(thread); state != values.Suspended {
		t.Fatal(state)
	}

	test.Expect(t, current(machine).Resume(caller, thread), "ok")

	if state, _ := current(machine).Inspect(thread); state != values.Ready {
		t.Fatal(state)
	}
}

func Test_k05_k06_k07_wait_reports_one_retained_outcome_and_a_killed_target_is_closed(t *testing.T) {
	machine, platform := booted(t), scripted()
	process := spawn(t, machine, platform)
	_, failure := current(machine).Wait(kernel.Caller{Process: process}, process)
	test.Expect(t, failure, "CONFLICT")
	test.Expect(t, current(machine).Kill(kernel.Loader, process, platform), "ok")

	for range 2 {
		ended, failure := current(machine).Wait(kernel.Loader, process)

		if failure.Failed || ended == nil || ended.End != values.Killed || ended.Code != nil {
			t.Fatal(ended, failure.String())
		}
	}

	test.Expect(t, current(machine).Resume(kernel.Loader, process), "CLOSED")

	if !slices.Equal(platform.discarded, []string{"domain-1"}) {
		t.Fatal(platform.discarded)
	}
}

func Test_i03_a_module_cannot_grant_itself_and_no_grant_exceeds_declared_needs(t *testing.T) {
	machine, platform := booted(t), scripted()
	process := spawn(t, machine, platform)
	right := func(target, action string) values.Right {
		return values.Right{Subject: process, Target: target, Action: action}
	}

	attempts := []struct {
		caller kernel.Caller
		right  values.Right
		want   string
	}{
		{kernel.Caller{Process: process}, right("demo#Echo", "Say"), "DENIED"},
		{kernel.Loader, right("demo#Echo", "Delete"), "DENIED"},
		{kernel.Loader, right("os.files#Files", "Read"), "DENIED"},
		{kernel.Loader, right("demo#Echo", "Say"), "ok"},
	}

	for _, attempt := range attempts {
		_, failure := current(machine).Grant(attempt.caller, attempt.right)
		test.Expect(t, failure, attempt.want)
	}

	if len(current(machine).Grants) != 1 {
		t.Fatal(current(machine).Grants)
	}
}

func Test_i04_q01_a_granted_operation_reaches_the_provider_and_a_sibling_does_not(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, _, _ := linked(t, machine, platform)
	initial := initial(machine, consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}, {Cause: values.Trap}}
	platform.traps[initial] = []values.Received{
		{Alias: "echo", Operation: "Shout", Payload: []byte("{}")},
		{Alias: "echo", Operation: "Say", Payload: []byte("{}")},
	}

	drain(machine, platform)

	want := []string{`{"err":{"rejected":{"reason":"DENIED"}}}`, `{"ok":null}`}

	if got := platform.answers(initial); !slices.Equal(got, want) {
		t.Fatal(got)
	}

	if !slices.ContainsFunc(platform.transfers, func(sent transfer) bool {
		return sent.entry == "demo#Say"
	}) {
		t.Fatal(platform.transfers)
	}
}

func Test_i05_revoke_closes_the_link_before_it_returns(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, _, grant := linked(t, machine, platform)
	test.Expect(t, current(machine).Revoke(kernel.Loader, grant, platform), "ok")

	if _, found := current(machine).Links[kernel.Route{Consumer: consumer, Alias: "echo"}]; found {
		t.Fatal("link kept")
	}
}

func answered(platform *fake, suffix string) bool {
	return slices.ContainsFunc(platform.transfers, func(sent transfer) bool {
		return bytes.HasSuffix(sent.payload, []byte(suffix))
	})
}

func Test_q03_an_oversized_payload_is_rejected_before_any_effect(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, _, _ := linked(t, machine, platform)
	initial := initial(machine, consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{
		{Alias: "echo", Operation: "Say", Payload: bytes.Repeat([]byte("x"), 65)},
	}

	drain(machine, platform)

	if slices.ContainsFunc(platform.transfers, func(sent transfer) bool { return sent.entry != "" }) {
		t.Fatal(platform.transfers)
	}

	if !answered(platform, `"EXHAUSTED"}}}`) {
		t.Fatal(platform.transfers)
	}
}

func Test_q06_calls_to_a_faulted_provider_end_unknown_after_delivery(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, machine, platform)
	initial := initial(machine, consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}}
	platform.script["e1:thread:6"] = []values.Dispatched{{Cause: values.Fault}}
	drain(machine, platform)

	ended, _ := current(machine).Wait(kernel.Loader, provider)

	if ended == nil || ended.End != values.Faulted || ended.Code != nil {
		t.Fatal(ended)
	}

	if !answered(platform, `"UNKNOWN"}}}`) {
		t.Fatal(platform.transfers)
	}
}

func Test_r01_r02_reservations_never_overcommit_and_a_lease_releases_once(t *testing.T) {
	machine, platform := booted(t), scripted()
	first, second := spawn(t, machine, platform), spawn(t, machine, platform)
	_, failure := current(machine).Reserve(kernel.Loader, first, values.Memory, 1000)
	test.Expect(t, failure, "ok")
	_, failure = current(machine).Reserve(kernel.Loader, second, values.Memory, 600)
	test.Expect(t, failure, "EXHAUSTED")

	lease, _ := current(machine).Reserve(kernel.Loader, first, "display", 1)
	_, failure = current(machine).Reserve(kernel.Loader, second, "display", 1)
	test.Expect(t, failure, "BUSY")
	test.Expect(t, current(machine).ReleaseLease(kernel.Loader, lease), "ok")
	test.Expect(t, current(machine).ReleaseLease(kernel.Loader, lease), "CLOSED")
	_, failure = current(machine).Reserve(kernel.Loader, second, "display", 1)
	test.Expect(t, failure, "ok")
}

func Test_s12_a_linked_and_granted_call_reaches_the_facility_and_an_ungranted_one_does_not(t *testing.T) {
	machine, platform := booted(t), scripted()
	driver := spawn(t, machine, platform)
	_, failure := current(
		machine,
	).Grant(kernel.Loader, values.Right{Subject: driver, Target: "demo#Screen", Action: "Show"})
	test.Expect(t, failure, "ok")

	screen := values.Contract{Service: "demo#Screen", Version: "1", Pin: "sha256:0"}
	test.Expect(t, current(machine).Link(kernel.Loader, driver, values.PlatformProvider, "screen", screen), "ok")
	test.Expect(t, current(machine).Resume(kernel.Loader, driver), "ok")
	initial := initial(machine, driver)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}, {Cause: values.Trap}}
	platform.traps[initial] = []values.Received{
		{Alias: "screen", Operation: "Show", Payload: []byte(`{"windows":[]}`)},
		{Alias: "screen", Operation: "Clear", Payload: []byte("{}")},
	}

	drain(machine, platform)

	if len(platform.accessed) != 1 || platform.accessed[0].facility != "demo#Screen" ||
		platform.accessed[0].operation != "Show" ||
		string(platform.accessed[0].payload) != `{"windows":[]}` {
		t.Fatal(platform.accessed)
	}

	if !answered(platform, `"DENIED"}}}`) {
		t.Fatal(platform.transfers)
	}
}
