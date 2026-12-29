package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func serviced(t *testing.T) (*kernel.Service, *fake) {
	t.Helper()

	platform := scripted()

	return &kernel.Service{Kernel: booted(t), Platform: platform}, platform
}

func asking(t *testing.T, service *kernel.Service, platform *fake, provider string) (string, string) {
	t.Helper()
	process := spawn(t, service.Kernel, platform)
	_, err := service.Grant(values.Right{Subject: process, Target: "demo#Echo", Action: "Say"})
	test.Expect(t, err, "ok")
	test.Expect(t, service.Link(process, provider, "echo", echo()), "ok")
	test.Expect(t, service.Resume(process), "ok")
	initial := initial(service.Kernel, process)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}}

	return process, initial
}

func Test_b09_a_call_to_the_loader_stops_the_run_and_waits_for_one_answer(t *testing.T) {
	service, platform := serviced(t)
	process, initial := asking(t, service, platform, values.LoaderProvider)
	ready, err := service.Run(50)
	test.Expect(t, err, "ok")

	asked, waiting, _ := service.Receive()

	if asked.Caller != process {
		t.Fatal(asked.Caller, process)
	}

	if !ready || !waiting || asked.Service != "demo#Echo" || asked.Operation != "Say" {
		t.Fatal(ready, asked)
	}

	if _, again, _ := service.Receive(); again || len(platform.answers(initial)) > 0 {
		t.Fatal("received twice")
	}

	test.Expect(t, service.Forward(asked.Call, "e1:process:absent"), "MISSING")
	test.Expect(t, service.Answer(asked.Call, []byte(`{"ok":{}}`)), "ok")
	test.Expect(t, service.Answer(asked.Call, []byte(`{"ok":{}}`)), "MISSING")

	if got := platform.answers(initial); len(got) != 1 {
		t.Fatal(got)
	}
}

func Test_b09_s05_a_forwarded_call_ends_its_process_when_it_returns(t *testing.T) {
	service, platform := serviced(t)
	process, initial := asking(t, service, platform, values.Programs)
	_, err := service.Run(50)
	test.Expect(t, err, "ok")

	asked, _, _ := service.Receive()

	if asked.Caller != process {
		t.Fatal(asked.Caller, process)
	}

	program, _, err := service.Spawn("module")
	test.Expect(t, err, "ok")
	test.Expect(t, service.Resume(program), "ok")
	test.Expect(t, service.Forward(asked.Call, program), "ok")
	drain(service.Kernel, platform)
	ended, err := service.Wait(program)
	test.Expect(t, err, "ok")

	got := platform.answers(initial)

	if ended.End != values.Killed || len(got) != 1 || got[0] != `{"ok":null}` {
		t.Fatal(ended, got)
	}
}

func Test_l08_l09_retarget_is_busy_under_an_exclusive_lease_and_then_ends_the_old_provider(t *testing.T) {
	service, platform := serviced(t)
	_, old, _ := linked(t, service.Kernel, platform)
	successor := spawn(t, service.Kernel, platform)
	lease, err := service.Reserve(old, "display", 1)
	test.Expect(t, err, "ok")
	test.Expect(t, service.Retarget(old, successor), "BUSY")
	test.Expect(t, service.Release(lease), "ok")
	test.Expect(t, service.Retarget(old, successor), "ok")
	drain(service.Kernel, platform)

	if ended, err := service.Wait(old); err != nil || ended.End != values.Killed {
		t.Fatal(ended, err)
	}

	_, err = service.Wait(successor)
	test.Expect(t, err, "BUSY")
}

func Test_k03_a_thread_that_uses_its_whole_budget_yields_to_ready_peers_but_never_starves(t *testing.T) {
	machine, platform := booted(t), scripted()

	hog, peer := spawn(t, machine, platform), spawn(t, machine, platform)

	for _, process := range []string{hog, peer} {
		test.Expect(t, current(machine).Resume(kernel.Loader, process), "ok")
	}

	starved, running := initial(machine, hog), initial(machine, peer)
	platform.script[starved] = []values.Dispatched{{Cause: values.Expired}, {Cause: values.Yield}}

	platform.script[running] = slices.Repeat([]values.Dispatched{{Cause: values.Yield}}, 20)

	for range 18 {
		if _, err := current(machine).Turn(platform); err != nil {
			t.Fatal(err)
		}
	}

	want := append(append([]string{starved}, slices.Repeat([]string{running}, 16)...), starved)

	if !slices.Equal(platform.dispatched, want) {
		t.Fatal(platform.dispatched)
	}
}
