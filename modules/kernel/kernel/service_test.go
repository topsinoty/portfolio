package kernel

import (
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func serviced(t *testing.T) (*Service, *fake) {
	t.Helper()
	platform := scripted()
	return &Service{Kernel: booted(t), Platform: platform}, platform
}

func asking(t *testing.T, service *Service, platform *fake, provider string) (string, string) {
	t.Helper()
	process := spawn(t, service.Kernel, platform)
	_, failure := service.Grant(values.Right{Subject: process, Target: "demo#Echo", Action: "Say"})
	expect(t, failure, "ok")
	expect(t, service.Link(process, provider, "echo", echo()), "ok")
	expect(t, service.Resume(process), "ok")
	initial := service.Kernel.initial(process)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}}
	return process, initial
}

func Test_b09_a_call_to_the_loader_stops_the_run_and_waits_for_one_answer(t *testing.T) {
	service, platform := serviced(t)
	_, initial := asking(t, service, platform, values.LoaderProvider)
	ready, failure := service.Run(50)
	expect(t, failure, "ok")
	asked, waiting, _ := service.Receive()
	if !ready || !waiting || asked.Service != "demo#Echo" || asked.Operation != "Say" {
		t.Fatal(ready, asked)
	}
	if _, again, _ := service.Receive(); again || len(platform.answers(initial)) > 0 {
		t.Fatal("received twice")
	}
	expect(t, service.Forward(asked.Call, "e1:process:absent"), "MISSING")
	expect(t, service.Answer(asked.Call, []byte(`{"ok":{}}`)), "ok")
	expect(t, service.Answer(asked.Call, []byte(`{"ok":{}}`)), "MISSING")
	if got := platform.answers(initial); len(got) != 1 {
		t.Fatal(got)
	}
}

func Test_b09_s05_a_forwarded_call_ends_its_process_when_it_returns(t *testing.T) {
	service, platform := serviced(t)
	_, initial := asking(t, service, platform, values.Programs)
	_, failure := service.Run(50)
	expect(t, failure, "ok")
	asked, _, _ := service.Receive()
	program, _, failure := service.Spawn("module")
	expect(t, failure, "ok")
	expect(t, service.Resume(program), "ok")
	expect(t, service.Forward(asked.Call, program), "ok")
	drain(service.Kernel, platform)
	ended, failure := service.Wait(program)
	expect(t, failure, "ok")
	if got := platform.answers(initial); ended.End != values.Killed || len(got) != 1 || got[0] != `{"ok":null}` {
		t.Fatal(ended, got)
	}
}

func Test_l08_l09_retarget_is_busy_under_an_exclusive_lease_and_then_ends_the_old_provider(t *testing.T) {
	service, platform := serviced(t)
	_, old, _ := linked(t, service.Kernel, platform)
	successor := spawn(t, service.Kernel, platform)
	lease, failure := service.Reserve(old, "display", 1)
	expect(t, failure, "ok")
	expect(t, service.Retarget(old, successor), "BUSY")
	expect(t, service.Release(lease), "ok")
	expect(t, service.Retarget(old, successor), "ok")
	drain(service.Kernel, platform)
	if ended, failure := service.Wait(old); failure.Failed || ended.End != values.Killed {
		t.Fatal(ended, reason(failure))
	}
	_, failure = service.Wait(successor)
	expect(t, failure, "BUSY")
}

func Test_k03_a_thread_that_uses_its_whole_budget_yields_to_ready_peers_but_never_starves(t *testing.T) {
	kernel, platform := booted(t), scripted()
	hog, peer := spawn(t, kernel, platform), spawn(t, kernel, platform)
	epoch := kernel.current()
	for _, process := range []string{hog, peer} {
		expect(t, epoch.Resume(Loader, process), "ok")
		epoch.Processes[process].Serving = true
	}
	epoch.Threads[kernel.initial(hog)].Yielding = patience
	waited := 0
	for epoch.pick() == kernel.initial(peer) {
		epoch.Ready = append(epoch.Ready, kernel.initial(peer))
		waited++
	}
	if waited != patience {
		t.Fatal(waited)
	}
}
