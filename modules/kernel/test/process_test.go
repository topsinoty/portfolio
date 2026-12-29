package kernel_test

import (
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func Test_b01_only_one_epoch_lives_and_without_one_everything_is_closed(t *testing.T) {
	machine := booted(t)

	machine.expect(machine.kernel.Initialize("e2", capacity()), "CONFLICT")
	machine.expect(machine.kernel.Halt("e2"), "CLOSED")
	machine.expect(machine.kernel.Halt("e1"), "ok")
	machine.expect(machine.kernel.Halt("e1"), "CLOSED")

	_, err := machine.kernel.LiveEpoch()
	machine.expect(err, "CLOSED")
	machine.expect(machine.kernel.Initialize("e2", capacity()), "ok")
}

func Test_b07_halt_discards_every_domain_even_when_one_cannot_be(t *testing.T) {
	machine := booted(t)
	first := machine.spawn()
	ended := machine.spawn()
	second := machine.spawn()
	machine.expect(machine.Kill(ended.id), "ok")
	machine.platform.discarded = nil
	machine.platform.stuck = first.domain

	machine.expect(machine.kernel.Halt("e1"), "FAILED")
	machine.same(machine.platform.discarded, []string{first.domain, second.domain})
}

func Test_k01_spawn_creates_fresh_identities_that_do_not_run_early(t *testing.T) {
	machine := booted(t)
	first := machine.spawn()
	second := machine.spawn()

	if first.id == second.id || first.thread == second.thread || first.domain == second.domain {
		t.Fatal(first, second)
	}

	machine.drain()
	machine.same(machine.platform.dispatched, nil)

	if state := machine.state(first.id); state != values.Suspended {
		t.Fatal(state)
	}

	_, _, err := machine.Spawn("absent")
	machine.expect(err, "MISSING")
}

func Test_k02_fork_thread_obeys_the_owner_limit_including_its_initial_thread(t *testing.T) {
	machine := booted(t)
	process := machine.spawn()

	for _, want := range []string{"ok", "ok", "EXHAUSTED"} {
		_, err := machine.ForkThread(process.id, "work")
		machine.expect(err, want)
	}

	_, err := machine.ForkThread(process.id, "")
	machine.expect(err, "INVALID")
	_, err = machine.ForkThread("e1:process:absent", "work")
	machine.expect(err, "MISSING")
}

func Test_k04_child_suspension_survives_parent_resume(t *testing.T) {
	machine := booted(t)
	process := machine.spawn()
	thread, err := machine.ForkThread(process.id, "work")
	machine.expect(err, "ok")
	machine.expect(machine.Suspend(thread), "ok")
	machine.expect(machine.Suspend(thread), "ok")
	machine.expect(machine.Resume(process.id), "ok")

	if state := machine.state(thread); state != values.Suspended {
		t.Fatal(state)
	}

	machine.expect(machine.Resume(thread), "ok")

	if state := machine.state(thread); state != values.Ready {
		t.Fatal(state)
	}
}

func Test_k04_a_wait_that_completes_during_a_suspension_is_consumed_once_after_the_resume(t *testing.T) {
	machine := booted(t)
	caller := machine.asking(values.LoaderProvider)
	machine.step()
	asked, _ := machine.Receive()
	machine.expect(machine.Suspend(caller.thread), "ok")
	machine.expect(machine.Suspend(caller.id), "ok")
	machine.expect(machine.Answer(asked.Call, []byte(done)), "ok")
	machine.expect(machine.Resume(caller.id), "ok")
	machine.drain()

	if runs := machine.platform.runs(caller.thread); runs != 1 {
		t.Fatal(runs)
	}

	machine.expect(machine.Resume(caller.thread), "ok")
	machine.drain()

	if runs := machine.platform.runs(caller.thread); runs != 2 {
		t.Fatal(runs)
	}

	machine.same(machine.platform.answered[caller.thread], []string{done})
}

func Test_k05_k06_k07_wait_reports_one_retained_outcome_and_a_killed_target_is_closed(t *testing.T) {
	machine := booted(t)
	process := machine.spawn()
	_, err := machine.Wait(process.id)
	machine.expect(err, "BUSY")
	machine.expect(machine.Kill(process.id), "ok")

	for range 2 {
		machine.ends(values.Killed, process)
	}

	machine.expect(machine.Resume(process.id), "CLOSED")
	machine.expect(machine.Resume(process.thread), "CLOSED")
	machine.expect(machine.Kill(process.id), "CLOSED")
	machine.expect(machine.Kill("e1:process:absent"), "MISSING")
	machine.same(machine.platform.discarded, []string{"domain-1"})
}
