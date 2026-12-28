package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"bytes"
	"slices"
	"testing"
)

func Test_k01_spawn_creates_fresh_identities_that_do_not_run_early(t *testing.T) {
	kernel, platform := booted(t), scripted()
	first, second := spawn(t, kernel, platform), spawn(t, kernel, platform)
	if first == second {
		t.Fatal(first)
	}
	drain(kernel, platform)
	if len(platform.dispatched) > 0 {
		t.Fatal(platform.dispatched)
	}
	if state, _ := kernel.current().Inspect(first); state != values.Suspended {
		t.Fatal(state)
	}
	_, failure := kernel.current().Spawn(Caller{Process: first}, "module", platform)
	expect(t, failure, "DENIED")
}

func Test_k02_fork_thread_obeys_the_owner_limit_including_its_initial_thread(t *testing.T) {
	kernel, platform := booted(t), scripted()
	process := spawn(t, kernel, platform)
	caller := Caller{Process: process}
	for _, want := range []string{"ok", "ok", "EXHAUSTED"} {
		_, failure := kernel.current().ForkThread(caller, process, "work", []byte("{}"), platform)
		expect(t, failure, want)
	}
}

func Test_k04_child_suspension_survives_parent_resume(t *testing.T) {
	kernel, platform := booted(t), scripted()
	process := spawn(t, kernel, platform)
	caller := Caller{Process: process}
	thread, _ := kernel.current().ForkThread(Loader, process, "work", []byte("{}"), platform)
	expect(t, kernel.current().Suspend(caller, thread), "ok")
	expect(t, kernel.current().Suspend(caller, thread), "ok")
	expect(t, kernel.current().Resume(Loader, process), "ok")
	if state, _ := kernel.current().Inspect(thread); state != values.Suspended {
		t.Fatal(state)
	}
	expect(t, kernel.current().Resume(caller, thread), "ok")
	if state, _ := kernel.current().Inspect(thread); state != values.Ready {
		t.Fatal(state)
	}
}

func Test_k05_k06_k07_wait_reports_one_retained_outcome_and_a_killed_target_is_closed(t *testing.T) {
	kernel, platform := booted(t), scripted()
	process := spawn(t, kernel, platform)
	_, failure := kernel.current().Wait(Caller{Process: process}, process)
	expect(t, failure, "CONFLICT")
	expect(t, kernel.current().Kill(Loader, process, platform), "ok")
	for range 2 {
		ended, failure := kernel.current().Wait(Loader, process)
		if failure.Failed || ended == nil || ended.End != values.Killed || ended.Code != nil {
			t.Fatal(ended, reason(failure))
		}
	}
	expect(t, kernel.current().Resume(Loader, process), "CLOSED")
	if !slices.Equal(platform.discarded, []string{"domain-1"}) {
		t.Fatal(platform.discarded)
	}
}

func Test_i03_a_module_cannot_grant_itself_and_no_grant_exceeds_declared_needs(t *testing.T) {
	kernel, platform := booted(t), scripted()
	process := spawn(t, kernel, platform)
	right := func(target, action string) values.Right {
		return values.Right{Subject: process, Target: target, Action: action}
	}
	attempts := []struct {
		caller Caller
		right  values.Right
		want   string
	}{
		{Caller{Process: process}, right("demo#Echo", "Say"), "DENIED"},
		{Loader, right("demo#Echo", "Delete"), "DENIED"},
		{Loader, right("os.files#Files", "Read"), "DENIED"},
		{Loader, right("demo#Echo", "Say"), "ok"},
	}
	for _, attempt := range attempts {
		_, failure := kernel.current().Grant(attempt.caller, attempt.right)
		expect(t, failure, attempt.want)
	}
	if len(kernel.current().Grants) != 1 {
		t.Fatal(kernel.current().Grants)
	}
}

func Test_i04_q01_a_granted_operation_reaches_the_provider_and_a_sibling_does_not(t *testing.T) {
	kernel, platform := booted(t), scripted()
	consumer, _, _ := linked(t, kernel, platform)
	initial := kernel.initial(consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}, {Cause: values.Trap}}
	platform.traps[initial] = []values.Received{
		{Alias: "echo", Operation: "Shout", Payload: []byte("{}")},
		{Alias: "echo", Operation: "Say", Payload: []byte("{}")},
	}
	drain(kernel, platform)
	want := []string{`{"err":{"rejected":{"reason":"DENIED"}}}`, `{"ok":null}`}
	if got := platform.answers(initial); !slices.Equal(got, want) {
		t.Fatal(got)
	}
	if !slices.ContainsFunc(platform.transfers, func(sent transfer) bool { return sent.entry == "demo#Say" }) {
		t.Fatal(platform.transfers)
	}
}

func Test_i05_revoke_closes_the_link_before_it_returns(t *testing.T) {
	kernel, platform := booted(t), scripted()
	consumer, _, grant := linked(t, kernel, platform)
	expect(t, kernel.current().Revoke(Loader, grant, platform), "ok")
	if _, found := kernel.current().Links[Route{Consumer: consumer, Alias: "echo"}]; found {
		t.Fatal("link kept")
	}
}

func answered(platform *fake, suffix string) bool {
	return slices.ContainsFunc(platform.transfers, func(sent transfer) bool {
		return bytes.HasSuffix(sent.payload, []byte(suffix))
	})
}

func Test_q03_an_oversized_payload_is_rejected_before_any_effect(t *testing.T) {
	kernel, platform := booted(t), scripted()
	consumer, _, _ := linked(t, kernel, platform)
	initial := kernel.initial(consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{{Alias: "echo", Operation: "Say", Payload: bytes.Repeat([]byte("x"), 65)}}
	drain(kernel, platform)
	if slices.ContainsFunc(platform.transfers, func(sent transfer) bool { return sent.entry != "" }) {
		t.Fatal(platform.transfers)
	}
	if !answered(platform, `"EXHAUSTED"}}}`) {
		t.Fatal(platform.transfers)
	}
}

func Test_q06_calls_to_a_faulted_provider_end_unknown_after_delivery(t *testing.T) {
	kernel, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, kernel, platform)
	initial := kernel.initial(consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}}
	platform.script["e1:thread:6"] = []values.Dispatched{{Cause: values.Fault}}
	drain(kernel, platform)
	if ended, _ := kernel.current().Wait(Loader, provider); ended == nil || ended.End != values.Faulted || ended.Code != nil {
		t.Fatal(ended)
	}
	if !answered(platform, `"UNKNOWN"}}}`) {
		t.Fatal(platform.transfers)
	}
}

func Test_r01_r02_reservations_never_overcommit_and_a_lease_releases_once(t *testing.T) {
	kernel, platform := booted(t), scripted()
	first, second := spawn(t, kernel, platform), spawn(t, kernel, platform)
	_, failure := kernel.current().Reserve(Loader, first, values.Memory, 1000)
	expect(t, failure, "ok")
	_, failure = kernel.current().Reserve(Loader, second, values.Memory, 600)
	expect(t, failure, "EXHAUSTED")
	lease, _ := kernel.current().Reserve(Loader, first, "display", 1)
	_, failure = kernel.current().Reserve(Loader, second, "display", 1)
	expect(t, failure, "BUSY")
	expect(t, kernel.current().ReleaseLease(Loader, lease), "ok")
	expect(t, kernel.current().ReleaseLease(Loader, lease), "CLOSED")
	_, failure = kernel.current().Reserve(Loader, second, "display", 1)
	expect(t, failure, "ok")
}

func Test_s12_a_linked_and_granted_call_reaches_the_facility_and_an_ungranted_one_does_not(t *testing.T) {
	kernel, platform := booted(t), scripted()
	driver := spawn(t, kernel, platform)
	_, failure := kernel.current().Grant(Loader, values.Right{Subject: driver, Target: "demo#Screen", Action: "Show"})
	expect(t, failure, "ok")
	screen := values.Contract{Service: "demo#Screen", Version: "1", Pin: "sha256:0"}
	expect(t, kernel.current().Link(Loader, driver, values.PlatformProvider, "screen", screen), "ok")
	expect(t, kernel.current().Resume(Loader, driver), "ok")
	initial := kernel.initial(driver)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}, {Cause: values.Trap}}
	platform.traps[initial] = []values.Received{
		{Alias: "screen", Operation: "Show", Payload: []byte(`{"windows":[]}`)},
		{Alias: "screen", Operation: "Clear", Payload: []byte("{}")},
	}
	drain(kernel, platform)
	if len(platform.accessed) != 1 || platform.accessed[0].facility != "demo#Screen" || platform.accessed[0].operation != "Show" || string(platform.accessed[0].payload) != `{"windows":[]}` {
		t.Fatal(platform.accessed)
	}
	if !answered(platform, `"DENIED"}}}`) {
		t.Fatal(platform.transfers)
	}
}
