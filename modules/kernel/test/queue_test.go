package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

const closed = `{"err":{"rejected":{"reason":"CLOSED"}}}`

func yielding(times int) []values.Dispatched {
	return slices.Repeat([]values.Dispatched{{Cause: values.Yield}}, times)
}

func Test_q02_calls_that_wait_together_run_in_the_order_they_were_admitted(t *testing.T) {
	machine, platform := booted(t), scripted()
	provider := ready(t, machine, platform)

	for range 60 {
		test.Expect(t, current(machine).Suspend(kernel.Loader, provider), "ok")
		_, first := invoke(machine, platform, provider, "{}")
		_, second := invoke(machine, platform, provider, "{}")
		test.Expect(t, current(machine).Resume(kernel.Loader, provider), "ok")
		platform.dispatched = nil
		drain(machine, platform)

		if want := []string{first, second}; !slices.Equal(platform.dispatched, want) {
			t.Fatal(platform.dispatched, want)
		}
	}
}

func Test_q02_q04_a_provider_finishes_a_call_its_caller_gave_up_before_it_enters_the_next(t *testing.T) {
	machine, platform := booted(t), scripted()
	provider := ready(t, machine, platform)
	slow, running := invoke(machine, platform, provider, "{}")
	platform.script[running] = yielding(3)
	_, err := current(machine).Turn(platform)
	test.Expect(t, err, "ok")
	test.Expect(t, current(machine).Abandon(slow), "UNKNOWN")

	origin, err := current(machine).Origin(running)
	test.Expect(t, err, "ok")

	if origin.Process != "controller" {
		t.Fatal(origin)
	}

	next, queued := invoke(machine, platform, provider, "{}")
	platform.dispatched = nil
	drain(machine, platform)

	if want := []string{running, running, running, queued}; !slices.Equal(platform.dispatched, want) {
		t.Fatal(platform.dispatched, want)
	}

	if _, found := current(machine).Take(slow); found {
		t.Fatal("a late result was kept")
	}

	if _, found := current(machine).Take(next); !found {
		t.Fatal("the next call has no result")
	}
}

func Test_l07_a_withdrawn_provider_ends_without_waiting_for_a_call_its_caller_gave_up(t *testing.T) {
	machine, platform := booted(t), scripted()
	provider := ready(t, machine, platform)
	hung, running := invoke(machine, platform, provider, "{}")
	platform.script[running] = yielding(100)

	for range 2 {
		_, err := current(machine).Turn(platform)
		test.Expect(t, err, "ok")
	}

	test.Expect(t, current(machine).Abandon(hung), "UNKNOWN")
	test.Expect(t, current(machine).Retarget(kernel.Loader, provider, values.AbsentProvider), "ok")
	_, err := current(machine).Turn(platform)
	test.Expect(t, err, "ok")

	ended, err := current(machine).Wait(kernel.Loader, provider)
	test.Expect(t, err, "ok")

	if ended.End != values.Killed {
		t.Fatal(ended)
	}
}

func Test_q06_the_next_call_runs_when_the_caller_of_the_first_one_ends(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, machine, platform)
	called(platform, initial(machine, consumer), "echo")
	drainInitial(t, machine, platform, provider)
	test.Expect(t, current(machine).Suspend(kernel.Loader, provider), "ok")

	for len(current(machine).Calls) == 0 {
		_, err := current(machine).Turn(platform)
		test.Expect(t, err, "ok")
	}

	next, _ := invoke(machine, platform, provider, "{}")
	test.Expect(t, current(machine).Resume(kernel.Loader, provider), "ok")
	test.Expect(t, current(machine).Kill(kernel.Loader, consumer, platform), "ok")
	drain(machine, platform)

	if _, found := current(machine).Take(next); !found {
		t.Fatal("the next call never ran")
	}
}

func drainInitial(t *testing.T, machine *kernel.Kernel, platform *fake, process string) {
	t.Helper()

	for !slices.Contains(platform.dispatched, initial(machine, process)) {
		_, err := current(machine).Turn(platform)
		test.Expect(t, err, "ok")
	}
}

func Test_i05_revoking_one_operation_withdraws_its_queued_call_and_leaves_its_sibling(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, grant := linked(t, machine, platform)
	_, err := current(machine).Grant(
		kernel.Loader,
		values.Right{Subject: consumer, Target: "demo#Echo", Action: "Shout"},
	)
	test.Expect(t, err, "ok")
	test.Expect(t, current(machine).Suspend(kernel.Loader, provider), "ok")

	first := initial(machine, consumer)
	platform.script[first] = []values.Dispatched{{Cause: values.Trap}, {Cause: values.Trap}}
	platform.traps[first] = []values.Received{
		{Alias: "echo", Operation: "Say", Payload: []byte("{}")},
		{Alias: "echo", Operation: "Shout", Payload: []byte("{}")},
	}
	drain(machine, platform)
	test.Expect(t, current(machine).Revoke(kernel.Loader, grant, platform), "ok")
	test.Expect(t, current(machine).Resume(kernel.Loader, provider), "ok")
	drain(machine, platform)

	if got := platform.answers(first); !slices.Equal(got, []string{closed, `{"ok":null}`}) {
		t.Fatal(got)
	}
}

func Test_q06_the_loader_never_receives_a_call_whose_caller_ended_or_whose_route_closed(t *testing.T) {
	endings := map[string]func(*kernel.Service, string) error{
		"kill":   func(service *kernel.Service, caller string) error { return service.Kill(caller) },
		"unlink": func(service *kernel.Service, caller string) error { return service.Unlink(caller, "echo") },
	}

	for name, end := range endings {
		service, platform := serviced(t)
		caller, _ := asking(t, service, platform, values.LoaderProvider)
		_, err := service.Run(50)
		test.Expect(t, err, "ok")
		test.Expect(t, end(service, caller), "ok")

		if asked, waiting, _ := service.Receive(); waiting {
			t.Fatal(name, asked)
		}
	}
}

func Test_b09_the_loader_may_answer_a_call_it_received_after_the_caller_ended(t *testing.T) {
	service, platform := serviced(t)
	caller, _ := asking(t, service, platform, values.LoaderProvider)
	_, err := service.Run(50)
	test.Expect(t, err, "ok")

	asked, _, _ := service.Receive()
	test.Expect(t, service.Kill(caller), "ok")
	test.Expect(t, service.Answer(asked.Call, []byte(`{"ok":{}}`)), "ok")
}

func Test_r03_a_finished_call_leaves_no_thread_behind_and_a_forked_thread_stays_terminated(t *testing.T) {
	machine, platform := booted(t), scripted()
	provider := ready(t, machine, platform)
	forked, err := current(machine).ForkThread(kernel.Loader, provider, "work", []byte("{}"), platform)
	test.Expect(t, err, "ok")
	drain(machine, platform)

	kept := len(current(machine).Threads)

	for range 20 {
		invoke(machine, platform, provider, "{}")
		withdrawn, _ := invoke(machine, platform, provider, "{}")
		test.Expect(t, current(machine).Abandon(withdrawn), "CANCELLED")
		drain(machine, platform)
	}

	if len(current(machine).Threads) != kept || len(current(machine).Processes[provider].Threads) != kept {
		t.Fatal(len(current(machine).Threads), kept)
	}

	test.Expect(t, current(machine).Resume(kernel.Loader, forked), "CLOSED")
}

func Test_s05_a_running_program_ends_with_the_call_the_bootloader_gave_up(t *testing.T) {
	service, platform := serviced(t)
	request := values.Request{Service: "demo#Echo", Operation: "Say", Payload: []byte("{}")}
	call, err := service.Invoke(values.Programs, request)
	test.Expect(t, err, "ok")

	program := started(t, service, platform)
	handler := current(service.Kernel).Calls[call].Handler
	platform.script[handler] = yielding(100)

	for !slices.Contains(platform.dispatched, handler) {
		_, err := current(service.Kernel).Turn(platform)
		test.Expect(t, err, "ok")
	}

	test.Expect(t, service.Abandon(call), "UNKNOWN")
	drain(service.Kernel, platform)
	ends(t, service, program)
}

func Test_q03_calls_to_the_loader_count_against_the_callers_limit(t *testing.T) {
	service, platform := serviced(t)
	caller, first := asking(t, service, platform, values.LoaderProvider)
	threads := []string{first}

	for range limits().OutstandingCalls {
		thread, err := service.ForkThread(caller, "demo#Run")
		test.Expect(t, err, "ok")
		called(platform, thread, "echo")

		threads = append(threads, thread)
	}

	drain(service.Kernel, platform)

	received := 0

	for _, waiting, _ := service.Receive(); waiting; _, waiting, _ = service.Receive() {
		received++
	}

	var refused []string

	for _, thread := range threads {
		refused = append(refused, platform.answers(thread)...)
	}

	if want := []string{`{"err":{"rejected":{"reason":"BUSY"}}}`}; received != 2 || !slices.Equal(refused, want) {
		t.Fatal(received, refused)
	}
}
