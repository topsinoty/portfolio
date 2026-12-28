package main

import (
	"bytes"
	"strings"
	"testing"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/bootloader/loader"
)

func Test_f02_the_core_boots_and_shuts_down_with_no_seeds_and_no_roles(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	epoch := started(t, boot, emptyPlan(), platform)
	if !strings.HasPrefix(epoch, "epoch-") {
		t.Fatal(epoch)
	}
	expect(t, boot.shutdown(epoch, platform), "ok")
	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}
}

func Test_f06_a_profile_missing_a_mandatory_bound_fails_closed(t *testing.T) {
	broken := bytes.Replace(profileSource, []byte("interrupt-ticks = 50"), []byte{}, 1)
	_, failure := newController(broken, policySource, catalogSource)
	expect(t, failure, "UNSUPPORTED")
	_, failure = trusted(t, policySource).start(emptyPlan(), &fake{interruptTicks: 500})
	expect(t, failure, "UNSUPPORTED")
}

func Test_b01_b07_a_second_start_conflicts_and_a_stale_epoch_is_closed(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	epoch := started(t, boot, emptyPlan(), platform)
	_, failure := boot.start(emptyPlan(), platform)
	expect(t, failure, "CONFLICT")
	expect(t, boot.shutdown(epoch, platform), "ok")
	expect(t, boot.shutdown(epoch, platform), "CLOSED")
	if next := started(t, boot, emptyPlan(), platform); next == epoch {
		t.Fatal(next)
	}
}

func Test_b02_b06_an_unrelated_choice_prevents_startup_and_leaves_nothing_running(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	files := kernel.Contract{Service: "os.files#Files", Version: "0.4.0", Pin: "sha256:none"}
	requested := emptyPlan()
	requested.roles = []kernel.Contract{files}
	requested.choices = []choice{{role: files, artifact: "sha256:unrelated"}}
	_, failure := boot.start(requested, platform)
	expect(t, failure, "INVALID")
	if platform.domains != 0 || boot.epoch != "" {
		t.Fatal(platform.domains, boot.epoch)
	}
	started(t, boot, emptyPlan(), platform)
}

func Test_b02_a_policy_naming_a_facility_the_platform_lacks_prevents_startup(t *testing.T) {
	boot := trusted(t, policySource)
	boot.policy.facilities[loader.Facility{Service: "os.missing#Screen", Role: "os.display#Display"}] = true
	_, failure := boot.start(emptyPlan(), &fake{})
	expect(t, failure, "UNSUPPORTED")
}

func Test_d02_deliver_reaches_only_a_live_display_manager_and_never_opens_the_desktop(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	_, failure := boot.deliver("Focus", []byte("{}"), platform)
	expect(t, failure, "CLOSED")
	started(t, boot, emptyPlan(), platform)
	attempts := []struct {
		operation string
		input     string
		want      string
	}{
		{"OpenDesktop", "{}", "INVALID"},
		{"Focus", "[1]", "INVALID"},
		{"Focus", "{}", "MISSING"},
	}
	for _, attempt := range attempts {
		_, failure := boot.deliver(attempt.operation, []byte(attempt.input), platform)
		expect(t, failure, attempt.want)
	}
}

func Test_p01_every_weaker_advertised_guarantee_prevents_startup(t *testing.T) {
	weakenings := []func(*kernel.Bounds){
		func(bounds *kernel.Bounds) { bounds.TicksPerSecond = 999 },
		func(bounds *kernel.Bounds) { bounds.InterruptTicks = 51 },
		func(bounds *kernel.Bounds) { bounds.TransitionTicks = 5001 },
		func(bounds *kernel.Bounds) { bounds.MaxPayloadBytes-- },
		func(bounds *kernel.Bounds) { bounds.Limits.MemoryBytes-- },
		func(bounds *kernel.Bounds) { bounds.Limits.Threads-- },
		func(bounds *kernel.Bounds) { bounds.Limits.OutstandingCalls-- },
	}
	for index, weaken := range weakenings {
		platform := &fake{weaken: weaken}
		_, failure := trusted(t, policySource).start(emptyPlan(), platform)
		if reason(failure) != "UNSUPPORTED" || platform.domains != 0 {
			t.Fatal(index, reason(failure), platform.domains)
		}
	}
	other := emptyPlan()
	other.profile = "another-profile"
	_, failure := trusted(t, policySource).start(other, &fake{})
	expect(t, failure, "UNSUPPORTED")
}

func Test_p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	started(t, boot, emptyPlan(), platform)
	files := kernel.Contract{Service: "os.files#Files", Version: "0.4.0", Pin: "sha256:0"}
	_, failure := boot.call(files, "Read", []byte("{}"), platform)
	expect(t, failure, "MISSING")
	platform.clock = lastTick - 10
	domains := platform.domains
	_, failure = boot.call(files, "Read", []byte("{}"), platform)
	expect(t, failure, "INVALID")
	if platform.domains != domains {
		t.Fatal(platform.domains)
	}
}

func Test_b03_initialize_establishes_policy_accounting_and_a_control_path_that_progresses_under_saturation(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	if _, failure := boot.kernel.Epoch(); !failure.Failed {
		t.Fatal("epoch before start")
	}
	epoch := started(t, boot, emptyPlan(), platform)
	capacity := boot.profile.capacity
	live, _ := boot.kernel.Epoch()
	if live.Policy != "desktop" || live.Capacity.Threads != capacity.Threads || capacity.ControlThreads == 0 {
		t.Fatal(live.Policy, live.Capacity)
	}
	staged := kernel.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: capacity.Limits}
	spawned := 0
	for {
		if _, failure := live.Spawn(kernel.Loader, staged, platform); failure.Failed {
			expect(t, failure, "EXHAUSTED")
			break
		}
		spawned++
	}
	if spawned != capacity.Threads-capacity.ControlThreads {
		t.Fatal(spawned)
	}
	expect(t, boot.shutdown(epoch, platform), "ok")
	if _, failure := boot.kernel.Epoch(); boot.quarantined || !failure.Failed {
		t.Fatal(boot.quarantined)
	}
}

func Test_a_run_without_a_supervisor_or_journal_drops_its_faults_and_runs_the_kernel(t *testing.T) {
	boot, platform := trusted(t, policySource), &fake{}
	started(t, boot, emptyPlan(), platform)
	boot.faults = []string{"crash"}
	_, failure := boot.advance(10, platform)
	expect(t, failure, "ok")
	if len(boot.faults) != 0 || boot.missed != 0 {
		t.Fatal(boot.faults, boot.missed)
	}
}
