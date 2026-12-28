package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"strings"
	"testing"
)

func Test_r03_each_lease_lives_until_its_holder_ends_and_the_last_end_reclaims_everything(t *testing.T) {
	kernel, platform := booted(t), scripted()
	first, second, _ := linked(t, kernel, platform)
	for _, holder := range []string{first, second} {
		_, failure := kernel.current().Reserve(Loader, holder, values.Memory, 500)
		expect(t, failure, "ok")
	}
	expect(t, kernel.current().Kill(Loader, first, platform), "ok")
	if reserved := kernel.current().Reserved(values.Memory); reserved != 500 {
		t.Fatal(reserved)
	}
	for _, lease := range kernel.current().Leases {
		if lease.Process != second {
			t.Fatal(lease)
		}
	}
	expect(t, kernel.current().Kill(Loader, second, platform), "ok")
	live := kernel.current()
	if live.Reserved(values.Memory) != 0 || len(live.Links) > 0 || len(live.Grants) > 0 {
		t.Fatal(live.Leases, live.Links, live.Grants)
	}
}

func Test_r04_kill_completes_with_every_ordinary_quota_exhausted(t *testing.T) {
	kernel, platform := booted(t), scripted()
	staged := values.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: limits()}
	expect(t, kernel.current().Stage(Loader, staged), "ok")
	var processes []string
	for {
		process, failure := kernel.current().Spawn(Loader, staged.Module, platform)
		if failure.Failed {
			break
		}
		processes = append(processes, process)
	}
	first := processes[0]
	for !kernel.reserving(first) {
	}
	for {
		if _, failure := kernel.current().ForkThread(Loader, first, "work", []byte("{}"), platform); failure.Failed {
			break
		}
	}
	_, failure := kernel.current().Reserve(Caller{Process: first}, first, values.Memory, 100)
	expect(t, failure, "EXHAUSTED")
	if len(processes) < 2 {
		t.Fatal(processes)
	}
	for _, process := range processes {
		expect(t, kernel.current().Kill(Loader, process, platform), "ok")
		if ended, _ := kernel.current().Wait(Loader, process); ended == nil || ended.End != values.Killed || ended.Code != nil {
			t.Fatal(ended)
		}
	}
	if kernel.current().Reserved(values.Memory) != 0 || kernel.current().LiveThreads() != 0 {
		t.Fatal(kernel.current().Leases, kernel.current().LiveThreads())
	}
	if process := spawn(t, kernel, platform); !strings.HasPrefix(process, "e1:") {
		t.Fatal(process)
	}
}

func (kernel *Kernel) reserving(process string) bool {
	_, failure := kernel.current().Reserve(Loader, process, values.Memory, 100)
	return failure.Failed
}
