package boot_test

import (
	"bytes"
	"slices"
	"strings"
	"testing"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_f02_the_core_boots_and_shuts_down_with_no_seeds_and_no_roles(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	epoch := started(t, controller, desktopSettings(t), emptyPlan(), platform)
	if !strings.HasPrefix(epoch, "epoch-") {
		t.Fatal(epoch)
	}
	expect(t, controller.Shutdown(epoch, platform.system()), "ok")
	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}
}

func Test_f06_a_profile_missing_a_mandatory_bound_fails_closed(t *testing.T) {
	broken := desktopSettings(t)
	broken.Profile = bytes.Replace(broken.Profile, []byte("interrupt-ticks = 50"), []byte{}, 1)
	_, failure := (&boot.Controller{}).Start(broken, emptyPlan(), (&fake{}).system())
	expect(t, failure, "UNSUPPORTED")
	_, failure = (&boot.Controller{}).Start(desktopSettings(t), emptyPlan(), (&fake{interruptTicks: 500}).system())
	expect(t, failure, "UNSUPPORTED")
}

func Test_b02_v02_a_malformed_setting_prevents_startup_and_never_touches_a_live_epoch(t *testing.T) {
	sound := desktopSettings(t)
	first := bytes.Index(sound.Catalog, []byte("{"))
	twice := slices.Concat(sound.Catalog[:first], sound.Catalog[first:bytes.IndexByte(sound.Catalog, '}')+1], []byte(","), sound.Catalog[first:])
	cases := []struct {
		given boot.Settings
		want  string
	}{
		{boot.Settings{Policy: sound.Policy, Catalog: sound.Catalog, Bundles: sound.Bundles}, "UNSUPPORTED"},
		{boot.Settings{Profile: append(slices.Clone(sound.Profile), "unread = 1\n"...), Policy: sound.Policy, Catalog: sound.Catalog, Bundles: sound.Bundles}, "UNSUPPORTED"},
		{boot.Settings{Profile: []byte("id = ["), Policy: sound.Policy, Catalog: sound.Catalog, Bundles: sound.Bundles}, "UNSUPPORTED"},
		{boot.Settings{Profile: sound.Profile, Catalog: sound.Catalog, Bundles: sound.Bundles}, "INVALID"},
		{boot.Settings{Profile: sound.Profile, Policy: bytes.Replace(sound.Policy, []byte("{"), []byte(`{"permit": [],`), 1), Catalog: sound.Catalog, Bundles: sound.Bundles}, "INVALID"},
		{boot.Settings{Profile: sound.Profile, Policy: bytes.Replace(sound.Policy, []byte(`"id": "desktop"`), []byte(`"id": "other"`), 1), Catalog: sound.Catalog, Bundles: sound.Bundles}, "INVALID"},
		{boot.Settings{Profile: sound.Profile, Policy: sound.Policy, Bundles: sound.Bundles}, "INVALID"},
		{boot.Settings{Profile: sound.Profile, Policy: sound.Policy, Catalog: []byte(`[{"service":"a"}]`)}, "INVALID"},
		{boot.Settings{Profile: sound.Profile, Policy: sound.Policy, Catalog: twice, Bundles: append(slices.Clone(sound.Bundles), sound.Bundles[0])}, "INVALID"},
	}
	damaged := slices.Clone(sound.Bundles)
	damaged[0] = append(slices.Clone(damaged[0]), ' ')
	for _, bundles := range [][][]byte{{}, sound.Bundles[1:], damaged, append(slices.Clone(sound.Bundles), []byte("extra"))} {
		given := sound
		given.Bundles = bundles
		_, failure := (&boot.Controller{}).Start(given, emptyPlan(), (&fake{}).system())
		expect(t, failure, "INVALID")
	}
	live, platform := &boot.Controller{}, &fake{}
	epoch := started(t, live, sound, emptyPlan(), platform)
	for _, broken := range cases {
		refusedStart := &boot.Controller{}
		_, failure := refusedStart.Start(broken.given, emptyPlan(), platform.system())
		expect(t, failure, broken.want)
		_, failure = live.Start(broken.given, emptyPlan(), platform.system())
		expect(t, failure, "CONFLICT")
		_, failure = refusedStart.Deliver("Focus", []byte("{}"), platform.system())
		expect(t, failure, "CLOSED")
		if platform.domains != 0 {
			t.Fatal(platform.domains)
		}
	}
	expect(t, live.Shutdown(epoch, platform.system()), "ok")
}

func Test_b01_b07_a_second_start_conflicts_and_a_stale_epoch_is_closed(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	epoch := started(t, controller, desktopSettings(t), emptyPlan(), platform)
	_, failure := controller.Start(desktopSettings(t), emptyPlan(), platform.system())
	expect(t, failure, "CONFLICT")
	expect(t, controller.Shutdown(epoch, platform.system()), "ok")
	expect(t, controller.Shutdown(epoch, platform.system()), "CLOSED")
	if next := started(t, controller, desktopSettings(t), emptyPlan(), platform); next == epoch {
		t.Fatal(next)
	}
}

func Test_b02_b06_an_unrelated_choice_prevents_startup_and_leaves_nothing_running(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	files := values.Contract{Service: "os.files#Files", Version: "0.4.0", Pin: "sha256:none"}
	requested := emptyPlan()
	requested.Roles = []values.Contract{files}
	requested.Choices = []boot.Choice{{Role: files, Artifact: "sha256:unrelated"}}
	_, failure := controller.Start(desktopSettings(t), requested, platform.system())
	expect(t, failure, "INVALID")
	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}
	_, failure = controller.Deliver("Focus", []byte("{}"), platform.system())
	expect(t, failure, "CLOSED")
	started(t, controller, desktopSettings(t), emptyPlan(), platform)
}

func Test_b02_a_policy_naming_a_facility_the_platform_lacks_prevents_startup(t *testing.T) {
	policy := `{"id": "desktop", "approve": [], "facilities": [{"service": "os.missing#Screen", "role": "os.display#Display"}]}`
	_, failure := (&boot.Controller{}).Start(trapSettings(t, policy), emptyPlan(), (&fake{}).system())
	expect(t, failure, "UNSUPPORTED")
}

func Test_d02_deliver_reaches_only_a_live_display_manager_and_never_opens_the_desktop(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	_, failure := controller.Deliver("Focus", []byte("{}"), platform.system())
	expect(t, failure, "CLOSED")
	started(t, controller, desktopSettings(t), emptyPlan(), platform)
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
		_, failure := controller.Deliver(attempt.operation, []byte(attempt.input), platform.system())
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
		_, failure := (&boot.Controller{}).Start(desktopSettings(t), emptyPlan(), platform.system())
		if reason(failure) != "UNSUPPORTED" || platform.domains != 0 {
			t.Fatal(index, reason(failure), platform.domains)
		}
	}
	other := emptyPlan()
	other.Profile = "another-profile"
	_, failure := (&boot.Controller{}).Start(desktopSettings(t), other, (&fake{}).system())
	expect(t, failure, "UNSUPPORTED")
}

func Test_p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	started(t, controller, desktopSettings(t), desktopPlan(t), platform)
	_, failure := controller.Deliver("Focus", []byte("{}"), platform.system())
	expect(t, failure, "ok")
	platform.clock = 1<<53 - 10
	dispatched := platform.dispatched
	_, failure = controller.Deliver("Focus", []byte("{}"), platform.system())
	expect(t, failure, "INVALID")
	if platform.dispatched != dispatched {
		t.Fatal(platform.dispatched, dispatched)
	}
}

func Test_b03_initialize_establishes_policy_accounting_and_a_control_path_that_progresses_under_saturation(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	if _, failure := platform.system().Kernel.Epoch(); !failure.Failed {
		t.Fatal("epoch before start")
	}
	epoch := started(t, controller, desktopSettings(t), emptyPlan(), platform)
	var declared struct {
		Capacity struct {
			Threads  int `toml:"threads"`
			Reserved int `toml:"control-reserve-threads"`
		} `toml:"capacity"`
	}
	if failure := toml.Unmarshal(shipped(t, "os/etc/profile.toml"), &declared); failure != nil {
		t.Fatal(failure)
	}
	live, _ := platform.system().Kernel.Epoch()
	if live.Policy != "desktop" || live.Capacity.Threads != declared.Capacity.Threads || declared.Capacity.Reserved == 0 {
		t.Fatal(live.Policy, live.Capacity)
	}
	staged := values.Staged{Module: "m", Profile: "browser-component", Image: []byte("i"), Limits: live.Capacity.Limits}
	expect(t, platform.system().Stage(staged), "ok")
	spawned := 0
	for {
		if _, failure := live.Spawn(kernel.Loader, staged.Module, platform); failure.Failed {
			expect(t, failure, "EXHAUSTED")
			break
		}
		spawned++
	}
	if spawned != declared.Capacity.Threads-declared.Capacity.Reserved {
		t.Fatal(spawned)
	}
	expect(t, controller.Shutdown(epoch, platform.system()), "ok")
	if _, failure := platform.system().Kernel.Epoch(); !failure.Failed {
		t.Fatal("epoch after shutdown")
	}
}

func Test_a_run_without_a_supervisor_or_journal_drops_its_faults_and_runs_the_kernel(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	started(t, controller, desktopSettings(t), desktopPlan(t), platform)
	platform.traps = []scriptedTrap{{}}
	_, failure := controller.Deliver("Focus", []byte("{}"), platform.system())
	expect(t, failure, "UNKNOWN")
	_, failure = controller.Advance(10, platform.system())
	expect(t, failure, "ok")
}
