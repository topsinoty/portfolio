package main

import (
	"bytes"
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_f02_the_core_boots_and_shuts_down_with_no_seeds_and_no_roles(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	epoch := started(t, boot, desktopSettings(t), emptyPlan(), platform)
	if !strings.HasPrefix(epoch, "epoch-") {
		t.Fatal(epoch)
	}
	expect(t, boot.shutdown(epoch, platform.system()), "ok")
	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}
}

func Test_f06_a_profile_missing_a_mandatory_bound_fails_closed(t *testing.T) {
	broken := desktopSettings(t)
	broken.profile = bytes.Replace(broken.profile, []byte("interrupt-ticks = 50"), []byte{}, 1)
	_, failure := (&controller{}).start(broken, emptyPlan(), (&fake{}).system())
	expect(t, failure, "UNSUPPORTED")
	_, failure = (&controller{}).start(desktopSettings(t), emptyPlan(), (&fake{interruptTicks: 500}).system())
	expect(t, failure, "UNSUPPORTED")
}

func Test_b02_v02_a_malformed_setting_prevents_startup_and_never_touches_a_live_epoch(t *testing.T) {
	sound := desktopSettings(t)
	first := bytes.Index(sound.catalog, []byte("{"))
	twice := slices.Concat(sound.catalog[:first], sound.catalog[first:bytes.IndexByte(sound.catalog, '}')+1], []byte(","), sound.catalog[first:])
	cases := []struct {
		given settings
		want  string
	}{
		{settings{policy: sound.policy, catalog: sound.catalog, bundles: sound.bundles}, "UNSUPPORTED"},
		{settings{profile: append(slices.Clone(sound.profile), "unread = 1\n"...), policy: sound.policy, catalog: sound.catalog, bundles: sound.bundles}, "UNSUPPORTED"},
		{settings{profile: []byte("id = ["), policy: sound.policy, catalog: sound.catalog, bundles: sound.bundles}, "UNSUPPORTED"},
		{settings{profile: sound.profile, catalog: sound.catalog, bundles: sound.bundles}, "INVALID"},
		{settings{profile: sound.profile, policy: bytes.Replace(sound.policy, []byte("{"), []byte(`{"permit": [],`), 1), catalog: sound.catalog, bundles: sound.bundles}, "INVALID"},
		{settings{profile: sound.profile, policy: bytes.Replace(sound.policy, []byte(`"id": "desktop"`), []byte(`"id": "other"`), 1), catalog: sound.catalog, bundles: sound.bundles}, "INVALID"},
		{settings{profile: sound.profile, policy: sound.policy, bundles: sound.bundles}, "INVALID"},
		{settings{profile: sound.profile, policy: sound.policy, catalog: []byte(`[{"service":"a"}]`)}, "INVALID"},
		{settings{profile: sound.profile, policy: sound.policy, catalog: twice, bundles: append(slices.Clone(sound.bundles), sound.bundles[0])}, "INVALID"},
	}
	damaged := slices.Clone(sound.bundles)
	damaged[0] = append(slices.Clone(damaged[0]), ' ')
	for _, bundles := range [][][]byte{{}, sound.bundles[1:], damaged, append(slices.Clone(sound.bundles), []byte("extra"))} {
		given := sound
		given.bundles = bundles
		_, failure := (&controller{}).start(given, emptyPlan(), (&fake{}).system())
		expect(t, failure, "INVALID")
	}
	live, platform := &controller{}, &fake{}
	epoch := started(t, live, sound, emptyPlan(), platform)
	for _, broken := range cases {
		boot := &controller{}
		_, failure := boot.start(broken.given, emptyPlan(), platform.system())
		expect(t, failure, broken.want)
		_, failure = live.start(broken.given, emptyPlan(), platform.system())
		expect(t, failure, "CONFLICT")
		if boot.epoch != "" || live.epoch != epoch || platform.domains != 0 {
			t.Fatal(boot.epoch, live.epoch, platform.domains)
		}
	}
	expect(t, live.shutdown(epoch, platform.system()), "ok")
}

func Test_b01_b07_a_second_start_conflicts_and_a_stale_epoch_is_closed(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	epoch := started(t, boot, desktopSettings(t), emptyPlan(), platform)
	_, failure := boot.start(desktopSettings(t), emptyPlan(), platform.system())
	expect(t, failure, "CONFLICT")
	expect(t, boot.shutdown(epoch, platform.system()), "ok")
	expect(t, boot.shutdown(epoch, platform.system()), "CLOSED")
	if next := started(t, boot, desktopSettings(t), emptyPlan(), platform); next == epoch {
		t.Fatal(next)
	}
}

func Test_b02_b06_an_unrelated_choice_prevents_startup_and_leaves_nothing_running(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	files := values.Contract{Service: "os.files#Files", Version: "0.4.0", Pin: "sha256:none"}
	requested := emptyPlan()
	requested.roles = []values.Contract{files}
	requested.choices = []choice{{role: files, artifact: "sha256:unrelated"}}
	_, failure := boot.start(desktopSettings(t), requested, platform.system())
	expect(t, failure, "INVALID")
	if platform.domains != 0 || boot.epoch != "" {
		t.Fatal(platform.domains, boot.epoch)
	}
	started(t, boot, desktopSettings(t), emptyPlan(), platform)
}

func Test_b02_a_policy_naming_a_facility_the_platform_lacks_prevents_startup(t *testing.T) {
	policy := `{"id": "desktop", "approve": [], "facilities": [{"service": "os.missing#Screen", "role": "os.display#Display"}]}`
	_, failure := (&controller{}).start(trapSettings(t, policy), emptyPlan(), (&fake{}).system())
	expect(t, failure, "UNSUPPORTED")
}

func Test_d02_deliver_reaches_only_a_live_display_manager_and_never_opens_the_desktop(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	_, failure := boot.deliver("Focus", []byte("{}"), platform.system())
	expect(t, failure, "CLOSED")
	started(t, boot, desktopSettings(t), emptyPlan(), platform)
	attempts := []struct {
		operation string
		input     string
		want      string
	}{
		{"OpenDesktop", "{}", "INVALID"},
		{"Finish", "{}", "INVALID"},
		{"Focus", "[1]", "INVALID"},
		{"Focus", "{}", "MISSING"},
	}
	for _, attempt := range attempts {
		_, failure := boot.deliver(attempt.operation, []byte(attempt.input), platform.system())
		expect(t, failure, attempt.want)
	}
}

func Test_p01_every_weaker_advertised_guarantee_prevents_startup(t *testing.T) {
	weakenings := []func(*values.Bounds){
		func(bounds *values.Bounds) { bounds.TicksPerSecond = 999 },
		func(bounds *values.Bounds) { bounds.InterruptTicks = 51 },
		func(bounds *values.Bounds) { bounds.TransitionTicks = 5001 },
		func(bounds *values.Bounds) { bounds.MaxPayloadBytes-- },
		func(bounds *values.Bounds) { bounds.Limits.MemoryBytes-- },
		func(bounds *values.Bounds) { bounds.Limits.Threads-- },
		func(bounds *values.Bounds) { bounds.Limits.OutstandingCalls-- },
	}
	for index, weaken := range weakenings {
		platform := &fake{weaken: weaken}
		_, failure := (&controller{}).start(desktopSettings(t), emptyPlan(), platform.system())
		if reason(failure) != "UNSUPPORTED" || platform.domains != 0 {
			t.Fatal(index, reason(failure), platform.domains)
		}
	}
	other := emptyPlan()
	other.profile = "another-profile"
	_, failure := (&controller{}).start(desktopSettings(t), other, (&fake{}).system())
	expect(t, failure, "UNSUPPORTED")
}

func Test_p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	started(t, boot, desktopSettings(t), emptyPlan(), platform)
	files := values.Contract{Service: "os.files#Files", Version: "0.4.0", Pin: "sha256:0"}
	_, failure := boot.call(files, "Read", []byte("{}"), platform.system())
	expect(t, failure, "MISSING")
	platform.clock = lastTick - 10
	domains := platform.domains
	_, failure = boot.call(files, "Read", []byte("{}"), platform.system())
	expect(t, failure, "INVALID")
	if platform.domains != domains {
		t.Fatal(platform.domains)
	}
}

func Test_b03_initialize_establishes_policy_accounting_and_a_control_path_that_progresses_under_saturation(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	if _, failure := platform.system().Kernel.Epoch(); !failure.Failed {
		t.Fatal("epoch before start")
	}
	epoch := started(t, boot, desktopSettings(t), emptyPlan(), platform)
	capacity := boot.profile.capacity
	live, _ := platform.system().Kernel.Epoch()
	if live.Policy != "desktop" || live.Capacity.Threads != capacity.Threads || capacity.ControlThreads == 0 {
		t.Fatal(live.Policy, live.Capacity)
	}
	staged := values.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: capacity.Limits}
	expect(t, platform.system().Stage(staged), "ok")
	spawned := 0
	for {
		if _, failure := live.Spawn(kernel.Loader, staged.Module, platform); failure.Failed {
			expect(t, failure, "EXHAUSTED")
			break
		}
		spawned++
	}
	if spawned != capacity.Threads-capacity.ControlThreads {
		t.Fatal(spawned)
	}
	expect(t, boot.shutdown(epoch, platform.system()), "ok")
	if _, failure := platform.system().Kernel.Epoch(); boot.quarantined || !failure.Failed {
		t.Fatal(boot.quarantined)
	}
}

func Test_a_run_without_a_supervisor_or_journal_drops_its_faults_and_runs_the_kernel(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	started(t, boot, desktopSettings(t), emptyPlan(), platform)
	boot.faults = []string{"crash"}
	_, failure := boot.advance(10, platform.system())
	expect(t, failure, "ok")
	if len(boot.faults) != 0 || boot.missed != 0 {
		t.Fatal(boot.faults, boot.missed)
	}
}
