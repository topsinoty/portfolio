package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func Test_b09_a_call_to_the_loader_stops_the_run_and_waits_for_one_answer(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.LoaderProvider)
	working, err := machine.Run(50)
	machine.expect(err, "ok")
	asked, waiting := machine.Receive()

	if !working || !waiting || asked.Caller != caller.id || asked.Service != "demo#Echo" ||
		asked.Operation != "Say" || string(asked.Payload) != "{}" {
		t.Fatal(working, asked)
	}

	if _, again := machine.Receive(); again || len(machine.platform.answered[caller.thread]) > 0 {
		t.Fatal("received twice")
	}

	machine.expect(machine.Forward(asked.Call, caller.id), "MISSING")
	machine.expect(machine.Answer(asked.Call, []byte(`{"ok":{}}`)), "ok")
	machine.expect(machine.Answer(asked.Call, []byte(`{"ok":{}}`)), "MISSING")
	machine.same(machine.platform.answered[caller.thread], []string{`{"ok":{}}`})
}

func Test_b09_the_loader_may_answer_a_call_it_received_after_the_caller_ended(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.LoaderProvider)
	machine.drain()

	asked, _ := machine.Receive()
	machine.expect(machine.Kill(caller.id), "ok")
	machine.expect(machine.Answer(asked.Call, []byte(`{"ok":{}}`)), "ok")
}

func Test_b09_s05_k05_a_program_ends_exited_with_its_final_code_once_it_answered(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.Programs)
	program, handler := machine.program()
	machine.platform.script[program.thread] = []values.Dispatched{{Cause: values.Exit, Code: coded(1)}}
	machine.platform.script[handler] = []values.Dispatched{{Cause: values.Exit, Code: coded(7)}}
	machine.stepUntil(func() bool { return len(machine.platform.answered[caller.thread]) > 0 })
	machine.expect(machine.Kill(program.id), "CLOSED")
	machine.drain()

	for range 2 {
		ended, err := machine.Wait(program.id)
		machine.expect(err, "ok")

		if ended.End != values.Exited || ended.Code == nil || *ended.Code != 7 {
			t.Fatal(ended)
		}
	}

	machine.same(machine.platform.answered[caller.thread], []string{done})
	machine.same(machine.platform.discarded, []string{program.domain})
}

func Test_k05_a_program_that_answers_nonsense_ends_faulted(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.Programs)
	program, handler := machine.program()
	machine.platform.results[handler] = "nonsense"
	machine.drain()

	machine.same(machine.platform.answered[caller.thread], []string{failed})
	machine.ends(values.Faulted, program)
}

func Test_k06_a_program_ends_with_its_caller_before_it_is_entered(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.Programs)
	program, handler := machine.program()
	machine.expect(machine.Kill(caller.id), "ok")
	machine.ends(values.Killed, caller, program)
	machine.drain()

	if runs := machine.platform.runs(handler) + machine.platform.runs(program.thread); runs > 0 {
		t.Fatal(machine.platform.dispatched)
	}
}

func Test_k06_a_running_program_and_the_program_it_called_end_with_the_first_caller(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.Programs)
	program, handler := machine.program()
	machine.platform.trap(handler, "echo", "Say", "{}")

	second, hung := machine.program()
	machine.platform.script[hung] = yielding(100)
	machine.stepUntilEntered(hung)

	machine.expect(machine.Kill(caller.id), "ok")
	machine.ends(values.Killed, caller, program, second)
}

func Test_k06_a_process_is_discarded_even_when_the_program_it_called_cannot_be(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.Programs)
	program, _ := machine.program()
	machine.platform.stuck = program.domain

	machine.expect(machine.Kill(caller.id), "FAILED")
	machine.ends(values.Killed, caller, program)

	if !slices.Contains(machine.platform.discarded, caller.domain) {
		t.Fatal(machine.platform.discarded)
	}
}

func Test_s05_a_running_program_ends_with_the_call_the_bootloader_gave_up(t *testing.T) {
	machine := booted(t)
	call, err := machine.Invoke(values.Programs, values.Request{
		Service:   "demo#Echo",
		Operation: "Say",
		Payload:   []byte("{}"),
	})
	machine.expect(err, "ok")

	program, handler := machine.program()
	machine.platform.script[handler] = yielding(100)
	machine.stepUntilEntered(handler)
	machine.expect(machine.Abandon(call), "UNKNOWN")
	machine.drain()
	machine.ends(values.Killed, program)
}

func Test_q03_calls_to_the_loader_count_against_the_callers_limit(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.LoaderProvider)
	threads := []string{caller.thread}

	for range limits().OutstandingCalls {
		thread, err := machine.ForkThread(caller.id, "demo#Run")
		machine.expect(err, "ok")
		machine.platform.trap(thread, "echo", "Say", "{}")

		threads = append(threads, thread)
	}

	received := 0
	machine.drain()

	for _, waiting := machine.Receive(); waiting; _, waiting = machine.Receive() {
		received++
		machine.drain()
	}

	var refused []string

	for _, thread := range threads {
		refused = append(refused, machine.platform.answered[thread]...)
	}

	machine.same(refused, []string{busy})

	if received != limits().OutstandingCalls {
		t.Fatal(received)
	}
}

func Test_q06_a_caller_that_ends_withdraws_its_call_before_the_loader_receives_it(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.Programs)
	machine.drain()
	machine.expect(machine.Kill(caller.id), "ok")

	if asked, waiting := machine.Receive(); waiting {
		t.Fatal(asked)
	}
}

func Test_q06_the_loader_never_receives_a_call_whose_caller_ended_or_whose_route_closed(t *testing.T) {
	endings := map[string]func(*machine, started) error{
		"kill":   func(machine *machine, caller started) error { return machine.Kill(caller.id) },
		"unlink": func(machine *machine, caller started) error { return machine.Unlink(caller.id, "echo") },
	}

	for name, end := range endings {
		machine := booted(t)
		caller := machine.asking(values.LoaderProvider)
		machine.drain()
		machine.expect(end(machine, caller), "ok")

		if asked, waiting := machine.Receive(); waiting {
			t.Fatal(name, asked)
		}
	}
}
