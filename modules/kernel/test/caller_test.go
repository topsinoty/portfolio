package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func called(platform *fake, thread, alias string) {
	platform.script[thread] = append(platform.script[thread], values.Dispatched{Cause: values.Trap})
	platform.traps[thread] = append(
		platform.traps[thread],
		values.Received{Alias: alias, Operation: "Say", Payload: []byte("{}")},
	)
}

func started(t *testing.T, service *kernel.Service, platform *fake) string {
	t.Helper()
	_, err := service.Run(50)
	test.Expect(t, err, "ok")

	asked, waiting, _ := service.Receive()

	if !waiting {
		t.Fatal("no call waits for the loader")
	}

	program := spawn(t, service.Kernel, platform)
	_, err = service.Grant(values.Right{Subject: program, Target: "demo#Echo", Action: "Say"})
	test.Expect(t, err, "ok")
	test.Expect(t, service.Link(program, values.Programs, "echo", echo()), "ok")
	test.Expect(t, service.Resume(program), "ok")
	test.Expect(t, service.Forward(asked.Call, program), "ok")

	return program
}

func ends(t *testing.T, service *kernel.Service, processes ...string) {
	t.Helper()

	for _, process := range processes {
		if ended, err := service.Wait(process); err != nil || ended.End != values.Killed {
			t.Fatal(process, ended, err)
		}
	}
}

func Test_q06_a_caller_that_ends_withdraws_its_call_before_the_loader_receives_it(t *testing.T) {
	service, platform := serviced(t)
	caller, _ := asking(t, service, platform, values.Programs)
	_, err := service.Run(50)
	test.Expect(t, err, "ok")
	test.Expect(t, service.Kill(caller), "ok")

	if asked, waiting, _ := service.Receive(); waiting {
		t.Fatal(asked)
	}
}

func Test_k06_a_program_ends_with_its_caller_before_it_is_entered(t *testing.T) {
	service, platform := serviced(t)
	caller, _ := asking(t, service, platform, values.Programs)
	program := started(t, service, platform)
	entered := len(platform.dispatched)

	test.Expect(t, service.Kill(caller), "ok")
	ends(t, service, caller, program)
	drain(service.Kernel, platform)

	if len(platform.dispatched) != entered {
		t.Fatal(platform.dispatched[entered:])
	}
}

func Test_k06_a_running_program_and_the_program_it_called_end_with_the_first_caller(t *testing.T) {
	service, platform := serviced(t)
	caller, _ := asking(t, service, platform, values.Programs)
	program := started(t, service, platform)
	handler := current(service.Kernel).Processes[program].Threads[1]

	called(platform, handler, "echo")

	second := started(t, service, platform)
	hung := current(service.Kernel).Processes[second].Threads[1]
	platform.script[hung] = slices.Repeat([]values.Dispatched{{Cause: values.Yield}}, 100)

	for range 4 {
		_, err := current(service.Kernel).Turn(platform)
		test.Expect(t, err, "ok")
	}

	test.Expect(t, service.Kill(caller), "ok")
	ends(t, service, caller, program, second)
}

func Test_l07_a_delivered_call_keeps_its_origin_and_its_provider_when_the_caller_ends(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, machine, platform)
	called(platform, initial(machine, consumer), "echo")
	platform.script["e1:thread:6"] = slices.Repeat([]values.Dispatched{{Cause: values.Yield}}, 100)

	for !slices.Contains(platform.dispatched, "e1:thread:6") {
		_, err := current(machine).Turn(platform)
		test.Expect(t, err, "ok")
	}

	test.Expect(t, current(machine).Kill(kernel.Loader, consumer, platform), "ok")
	origin, err := current(machine).Origin("e1:thread:6")
	test.Expect(t, err, "ok")

	if origin.Process != consumer {
		t.Fatal(origin)
	}

	_, err = current(machine).Wait(kernel.Loader, provider)
	test.Expect(t, err, "BUSY")
}

func Test_q01_closing_one_alias_leaves_a_queued_call_through_another(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, machine, platform)
	test.Expect(t, current(machine).Link(kernel.Loader, consumer, provider, "other", echo()), "ok")
	called(platform, initial(machine, consumer), "other")

	for len(current(machine).Calls) == 0 {
		_, err := current(machine).Turn(platform)
		test.Expect(t, err, "ok")
	}

	test.Expect(t, current(machine).Unlink(kernel.Loader, consumer, "echo", platform), "ok")
	drain(machine, platform)

	if got := platform.answers(initial(machine, consumer)); !slices.Equal(got, []string{`{"ok":null}`}) {
		t.Fatal(got)
	}
}
