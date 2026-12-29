package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"slices"
	"testing"
)

func Test_f07_an_unauthorized_caller_learns_nothing_about_whether_a_target_exists(t *testing.T) {
	kernel, platform := booted(t), scripted()
	outsider := Caller{Process: spawn(t, kernel, platform)}
	target, _, grant := linked(t, kernel, platform)
	for _, name := range []string{target, "e1:process:absent"} {
		live := kernel.current()
		expect(t, live.Kill(outsider, name, platform), "DENIED")
		expect(t, live.Suspend(outsider, name), "DENIED")
		expect(t, live.Resume(outsider, name), "DENIED")
		_, failure := live.Wait(outsider, name)
		expect(t, failure, "DENIED")
	}
	for _, name := range []string{grant, "e1:grant:absent"} {
		expect(t, kernel.current().Revoke(outsider, name, platform), "DENIED")
	}
	_, failure := kernel.current().Grant(outsider, values.Right{Subject: "e1:process:absent", Target: "demo#Echo", Action: "Say"})
	expect(t, failure, "DENIED")
}

func Test_i07_a_restarted_module_inherits_no_authority_from_its_old_identity(t *testing.T) {
	kernel, platform := booted(t), scripted()
	old := spawn(t, kernel, platform)
	right := func(subject string) values.Right {
		return values.Right{Subject: subject, Target: "demo#Echo", Action: "Say"}
	}
	_, failure := kernel.current().Grant(Loader, right(old))
	expect(t, failure, "ok")
	expect(t, kernel.current().Kill(Loader, old, platform), "ok")
	fresh := spawn(t, kernel, platform)
	if fresh == old || kernel.current().Holds(fresh, "demo#Echo", "Say") || kernel.current().Holds(old, "demo#Echo", "Say") {
		t.Fatal(fresh, old, kernel.current().Grants)
	}
	_, failure = kernel.current().Grant(Loader, right(old))
	expect(t, failure, "MISSING")
}

func Test_f05_an_ordinary_module_is_denied_every_privileged_entry_to_spawning_linking_grants_dispatch_and_the_epoch(t *testing.T) {
	kernel, platform := booted(t), scripted()
	ordinary := Caller{Process: spawn(t, kernel, platform)}
	target, provider, grant := linked(t, kernel, platform)
	lease, _ := kernel.current().Reserve(Loader, target, values.Memory, 10)
	staged := values.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: limits()}
	right := values.Right{Subject: target, Target: "os.process#Process", Action: "Kill"}
	request := values.Request{Service: "demo#Echo", Operation: "Say", Payload: []byte("{}")}
	live := kernel.current()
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
		if reason(failure) != "DENIED" {
			t.Fatal(entry, reason(failure))
		}
	}
	expect(t, kernel.Halt(ordinary, live.ID, platform), "DENIED")
	expect(t, kernel.Initialize(ordinary, "e2", "policy", live.Capacity), "DENIED")
	if kernel.current().Processes[target].End != nil {
		t.Fatal("target ended")
	}
}

func Test_l03_f07_an_absent_provider_is_missing_only_to_an_authorized_caller_and_other_links_still_work(t *testing.T) {
	kernel, platform := booted(t), scripted()
	consumer, _, _ := linked(t, kernel, platform)
	_, failure := kernel.current().Grant(Loader, values.Right{Subject: consumer, Target: "demo#Screen", Action: "Show"})
	expect(t, failure, "ok")
	screen := values.Contract{Service: "demo#Screen", Version: "1", Pin: "sha256:0"}
	expect(t, kernel.current().Link(Loader, consumer, values.AbsentProvider, "screen", screen), "ok")
	got := calls(kernel, platform, consumer, []values.Received{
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
	kernel, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, kernel, platform)
	expect(t, kernel.current().End(provider, values.Faulted, platform), "ok")
	got := calls(kernel, platform, consumer, []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}})
	if !slices.Equal(got, []string{missing}) {
		t.Fatal(got)
	}
	expect(t, kernel.current().Kill(Loader, consumer, platform), "ok")
	if len(kernel.current().Links) > 0 {
		t.Fatal(kernel.current().Links)
	}
}

const (
	missing = `{"err":{"rejected":{"reason":"MISSING"}}}`
	denied  = `{"err":{"rejected":{"reason":"DENIED"}}}`
)

func calls(kernel *Kernel, platform *fake, consumer string, made []values.Received) []string {
	initial := kernel.initial(consumer)
	for range made {
		platform.script[initial] = append(platform.script[initial], values.Dispatched{Cause: values.Trap})
	}
	platform.traps[initial] = made
	drain(kernel, platform)
	return platform.answers(initial)
}
