package kernel_test

import (
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func Test_r01_r02_reservations_never_overcommit_and_a_lease_releases_once(t *testing.T) {
	machine := booted(t)
	first := machine.spawn()
	second := machine.spawn()
	reserve := func(process started, resource string, amount uint64, want string) string {
		lease, err := machine.Reserve(process.id, resource, amount)
		machine.expect(err, want)

		return lease
	}

	reserve(first, values.Memory, 0, "INVALID")
	reserve(first, values.Memory, 1000, "ok")
	reserve(first, values.Memory, 1, "EXHAUSTED")
	reserve(second, values.Memory, 600, "EXHAUSTED")
	reserve(first, "display", 2, "INVALID")

	lease := reserve(first, "display", 1, "ok")
	reserve(second, "display", 1, "BUSY")
	machine.expect(machine.Release(lease), "ok")
	machine.expect(machine.Release(lease), "CLOSED")
	reserve(second, "display", 1, "ok")
	reserve(started{id: "e1:process:absent"}, "other", 1, "MISSING")
}

func Test_r03_each_lease_lives_until_its_holder_ends_and_the_last_end_reclaims_everything(t *testing.T) {
	machine := booted(t)
	first, second, grant := machine.linked()
	other := machine.spawn()
	leases := map[string]string{}

	for _, holder := range []started{first, second} {
		lease, err := machine.Reserve(holder.id, values.Memory, 500)
		machine.expect(err, "ok")

		leases[holder.id] = lease
	}

	machine.expect(machine.Kill(first.id), "ok")
	machine.expect(machine.Release(leases[first.id]), "CLOSED")
	machine.expect(machine.Unlink(first.id, "echo"), "MISSING")
	machine.expect(machine.Revoke(grant), "MISSING")

	_, err := machine.Reserve(other.id, values.Memory, 1000)
	machine.expect(err, "ok")
	_, err = machine.Reserve(second.id, values.Memory, 1)
	machine.expect(err, "EXHAUSTED")
	_, err = machine.Reserve(first.id, values.Memory, 1)
	machine.expect(err, "CLOSED")

	machine.expect(machine.Kill(second.id), "ok")
	machine.expect(machine.Release(leases[second.id]), "CLOSED")
	_, err = machine.Reserve(machine.spawn().id, values.Memory, 500)
	machine.expect(err, "ok")
}

func Test_r03_a_finished_call_leaves_no_thread_behind_and_a_forked_thread_stays_terminated(t *testing.T) {
	machine := booted(t)
	provider := machine.serving()
	forked, err := machine.ForkThread(provider.id, "work")
	machine.expect(err, "ok")
	machine.drain()

	for range 20 {
		_, finished := machine.invoke(provider, "{}")
		call, withdrawn := machine.invoke(provider, "{}")
		machine.expect(machine.Abandon(call), "CANCELLED")
		machine.drain()

		for _, thread := range []string{finished, withdrawn} {
			_, err := machine.Inspect(thread)
			machine.expect(err, "MISSING")
		}
	}

	machine.expect(machine.Resume(forked), "CLOSED")
}

func Test_r04_kill_completes_with_every_ordinary_quota_exhausted(t *testing.T) {
	machine := booted(t)

	fill := func() []started {
		var processes []started

		for range capacity().Threads - capacity().ControlThreads {
			processes = append(processes, machine.spawn())
		}

		_, _, err := machine.Spawn("module")
		machine.expect(err, "EXHAUSTED")
		_, err = machine.ForkThread(processes[0].id, "work")
		machine.expect(err, "EXHAUSTED")

		for range 10 {
			_, err := machine.Reserve(processes[0].id, values.Memory, 100)
			machine.expect(err, "ok")
		}

		_, err = machine.Reserve(processes[0].id, values.Memory, 100)
		machine.expect(err, "EXHAUSTED")

		return processes
	}

	for range 2 {
		for _, process := range fill() {
			machine.expect(machine.Kill(process.id), "ok")
			machine.ends(values.Killed, process)
		}
	}

	if process := machine.spawn(); !strings.HasPrefix(process.id, "e1:") {
		t.Fatal(process)
	}
}
