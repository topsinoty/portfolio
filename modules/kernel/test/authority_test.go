package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_f07_an_unauthorized_caller_learns_nothing_about_whether_a_target_exists(t *testing.T) {
	machine, platform := booted(t), scripted()
	outsider := kernel.Caller{Process: spawn(t, machine, platform)}

	target, _, grant := linked(t, machine, platform)

	for _, name := range []string{target, "e1:process:absent"} {
		live := current(machine)
		test.Expect(t, live.Kill(outsider, name, platform), "DENIED")
		test.Expect(t, live.Suspend(outsider, name), "DENIED")
		test.Expect(t, live.Resume(outsider, name), "DENIED")
		_, failure := live.Wait(outsider, name)
		test.Expect(t, failure, "DENIED")
	}

	for _, name := range []string{grant, "e1:grant:absent"} {
		test.Expect(t, current(machine).Revoke(outsider, name, platform), "DENIED")
	}

	_, failure := current(
		machine,
	).Grant(outsider, values.Right{Subject: "e1:process:absent", Target: "demo#Echo", Action: "Say"})
	test.Expect(t, failure, "DENIED")
}

func Test_i07_a_restarted_module_inherits_no_authority_from_its_old_identity(t *testing.T) {
	machine, platform := booted(t), scripted()
	old := spawn(t, machine, platform)
	right := func(subject string) values.Right {
		return values.Right{Subject: subject, Target: "demo#Echo", Action: "Say"}
	}

	_, failure := current(machine).Grant(kernel.Loader, right(old))
	test.Expect(t, failure, "ok")
	test.Expect(t, current(machine).Kill(kernel.Loader, old, platform), "ok")

	fresh := spawn(t, machine, platform)

	if fresh == old || current(machine).Holds(fresh, "demo#Echo", "Say") ||
		current(machine).Holds(old, "demo#Echo", "Say") {
		t.Fatal(fresh, old, current(machine).Grants)
	}

	_, failure = current(machine).Grant(kernel.Loader, right(old))
	test.Expect(t, failure, "MISSING")
}

func Test_f05_an_ordinary_module_is_denied_every_privileged_entry_to_spawning_linking_grants_dispatch_and_the_epoch(
	t *testing.T,
) {
	machine, platform := booted(t), scripted()
	ordinary := kernel.Caller{Process: spawn(t, machine, platform)}
	target, provider, grant := linked(t, machine, platform)
	lease, _ := current(machine).Reserve(kernel.Loader, target, values.Memory, 10)
	staged := values.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: limits()}
	right := values.Right{Subject: target, Target: "os.process#Process", Action: "Kill"}
	request := values.Request{Service: "demo#Echo", Operation: "Say", Payload: []byte("{}")}
	live := current(machine)
	refusal := func(_ string, failure values.Failure) values.Failure { return failure }
	attempts := map[string]values.Failure{
		"stage":    live.Stage(ordinary, staged),
		"spawn":    refusal(live.Spawn(ordinary, "m", platform)),
		"link":     live.Link(ordinary, target, provider, "other", echo()),
		"unlink":   live.Unlink(ordinary, target, "demo:echo/echo@1", platform),
		"retarget": live.Retarget(ordinary, provider, target),
		"grant":    refusal(live.Grant(ordinary, right)),
		"revoke":   live.Revoke(ordinary, grant, platform),
		"invoke":   refusal(live.Invoke(ordinary, provider, request, platform)),
		"fork":     refusal(live.ForkThread(ordinary, target, "demo#Say", []byte("{}"), platform)),
		"suspend":  live.Suspend(ordinary, target),
		"resume":   live.Resume(ordinary, target),
		"kill":     live.Kill(ordinary, target, platform),
		"reserve":  refusal(live.Reserve(ordinary, target, values.Memory, 1)),
		"release":  live.ReleaseLease(ordinary, lease),
	}

	_, attempts["wait"] = live.Wait(ordinary, target)

	for entry, failure := range attempts {
		if failure.String() != "DENIED" {
			t.Fatal(entry, failure.String())
		}
	}

	test.Expect(t, machine.Halt(ordinary, live.ID, platform), "DENIED")
	test.Expect(t, machine.Initialize(ordinary, "e2", "policy", live.Capacity), "DENIED")

	if current(machine).Processes[target].End != nil {
		t.Fatal("target ended")
	}
}

func Test_l03_f07_an_absent_provider_is_missing_only_to_an_authorized_caller_and_other_links_still_work(
	t *testing.T,
) {
	machine, platform := booted(t), scripted()
	consumer, _, _ := linked(t, machine, platform)
	_, failure := current(
		machine,
	).Grant(kernel.Loader, values.Right{Subject: consumer, Target: "demo#Screen", Action: "Show"})
	test.Expect(t, failure, "ok")

	screen := values.Contract{Service: "demo#Screen", Version: "1", Pin: "sha256:0"}
	test.Expect(t, current(machine).Link(kernel.Loader, consumer, values.AbsentProvider, "screen", screen), "ok")

	got := calls(machine, platform, consumer, []values.Received{
		{Alias: "screen", Operation: "Show", Payload: []byte("{}")},
		{Alias: "echo", Operation: "Say", Payload: []byte("{}")},
		{Alias: "screen", Operation: "Clear", Payload: []byte("{}")},
		{Alias: "undeclared", Operation: "Show", Payload: []byte("{}")},
	})

	if !slices.Equal(got, []string{missing, `{"ok":null}`, denied, denied}) {
		t.Fatal(got)
	}
}

func Test_l10_a_call_to_a_provider_that_died_is_missing_and_its_link_ends_with_the_consumer(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, machine, platform)
	test.Expect(t, current(machine).End(provider, values.Faulted, platform), "ok")

	got := calls(
		machine,
		platform,
		consumer,
		[]values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}},
	)

	if !slices.Equal(got, []string{missing}) {
		t.Fatal(got)
	}

	test.Expect(t, current(machine).Kill(kernel.Loader, consumer, platform), "ok")

	if len(current(machine).Links) > 0 {
		t.Fatal(current(machine).Links)
	}
}

const (
	missing = `{"err":{"rejected":{"reason":"MISSING"}}}`
	denied  = `{"err":{"rejected":{"reason":"DENIED"}}}`
)

func calls(machine *kernel.Kernel, platform *fake, consumer string, made []values.Received) []string {
	initial := initial(machine, consumer)

	for range made {
		platform.script[initial] = append(platform.script[initial], values.Dispatched{Cause: values.Trap})
	}

	platform.traps[initial] = made
	drain(machine, platform)

	return platform.answers(initial)
}

type severed struct {
	*fake
}

func (severed) Transfer(string, string, string, []byte) values.Failure {
	return values.Rejected(values.Closed)
}

func Test_i05_revoking_from_a_process_that_ends_meanwhile_closes_every_link_it_had(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, grant := linked(t, machine, platform)
	live := current(machine)
	test.Expect(t, live.Link(kernel.Loader, consumer, provider, "second", echo()), "ok")
	live.Calls["queued"] = &kernel.Call{
		Consumer:     consumer,
		CallerThread: initial(machine, consumer),
		Provider:     provider,
	}

	test.Expect(t, live.Revoke(kernel.Loader, grant, severed{platform}), "ok")

	if len(live.Links) > 0 {
		t.Fatal(live.Links)
	}

	ended, _ := live.Wait(kernel.Loader, consumer)

	if ended.End != values.Faulted {
		t.Fatal(ended)
	}
}
