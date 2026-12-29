package kernel_test

import (
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_r03_each_lease_lives_until_its_holder_ends_and_the_last_end_reclaims_everything(t *testing.T) {
	machine, platform := booted(t), scripted()

	first, second, _ := linked(t, machine, platform)

	for _, holder := range []string{first, second} {
		_, failure := current(machine).Reserve(kernel.Loader, holder, values.Memory, 500)
		test.Expect(t, failure, "ok")
	}

	test.Expect(t, current(machine).Kill(kernel.Loader, first, platform), "ok")

	if reserved := current(machine).Reserved(values.Memory); reserved != 500 {
		t.Fatal(reserved)
	}

	for _, lease := range current(machine).Leases {
		if lease.Process != second {
			t.Fatal(lease)
		}
	}

	test.Expect(t, current(machine).Kill(kernel.Loader, second, platform), "ok")

	live := current(machine)

	if live.Reserved(values.Memory) != 0 || len(live.Links) > 0 || len(live.Grants) > 0 {
		t.Fatal(live.Leases, live.Links, live.Grants)
	}
}

func Test_r04_kill_completes_with_every_ordinary_quota_exhausted(t *testing.T) {
	machine, platform := booted(t), scripted()
	staged := values.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: limits()}
	test.Expect(t, current(machine).Stage(kernel.Loader, staged), "ok")

	var processes []string

	for {
		process, failure := current(machine).Spawn(kernel.Loader, staged.Module, platform)

		if failure.Failed {
			break
		}

		processes = append(processes, process)
	}

	first := processes[0]

	for !reserving(machine, first) {
	}

	for {
		_, failure := current(machine).ForkThread(kernel.Loader, first, "work", []byte("{}"), platform)

		if failure.Failed {
			break
		}
	}

	_, failure := current(machine).Reserve(kernel.Caller{Process: first}, first, values.Memory, 100)
	test.Expect(t, failure, "EXHAUSTED")

	if len(processes) < 2 {
		t.Fatal(processes)
	}

	for _, process := range processes {
		test.Expect(t, current(machine).Kill(kernel.Loader, process, platform), "ok")

		ended, _ := current(machine).Wait(kernel.Loader, process)

		if ended == nil || ended.End != values.Killed || ended.Code != nil {
			t.Fatal(ended)
		}
	}

	if current(machine).Reserved(values.Memory) != 0 || current(machine).LiveThreads() != 0 {
		t.Fatal(current(machine).Leases, current(machine).LiveThreads())
	}

	if process := spawn(t, machine, platform); !strings.HasPrefix(process, "e1:") {
		t.Fatal(process)
	}
}

func reserving(machine *kernel.Kernel, process string) bool {
	_, failure := current(machine).Reserve(kernel.Loader, process, values.Memory, 100)

	return failure.Failed
}
