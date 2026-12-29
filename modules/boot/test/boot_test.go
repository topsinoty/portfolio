package boot_test

import (
	"bytes"
	"strings"
	"testing"

	"github.com/BurntSushi/toml"

	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

func Test_f02_the_core_boots_and_shuts_down_with_no_seeds_and_no_roles(t *testing.T) {
	controller, system := powered()

	epoch := started(t, controller, desktopSettings(t), emptyPlan())

	if !strings.HasPrefix(epoch, "epoch-") {
		t.Fatal(epoch)
	}

	test.Expect(t, controller.Shutdown(epoch), "ok")

	if len(system.Spawned) > 0 {
		t.Fatal(system.Spawned)
	}
}

func Test_f06_a_profile_missing_a_mandatory_bound_fails_closed(t *testing.T) {
	broken := desktopSettings(t)
	broken.Profile = bytes.Replace(broken.Profile, []byte("interrupt-ticks = 50"), []byte{}, 1)
	controller, _ := powered()
	_, err := controller.Start(broken, emptyPlan())
	test.Expect(t, err, "UNSUPPORTED")
}

func Test_b02_v02_a_malformed_setting_prevents_startup_and_never_touches_a_live_epoch(t *testing.T) {
	sound := desktopSettings(t)

	cases := []struct {
		breaking func(*core.Settings)
		want     string
	}{
		{func(given *core.Settings) { given.Profile = nil }, "UNSUPPORTED"},
		{func(given *core.Settings) { given.Profile = append(given.Profile, "unread = 1\n"...) }, "UNSUPPORTED"},
		{func(given *core.Settings) { given.Profile = []byte("id = [") }, "UNSUPPORTED"},
		{func(given *core.Settings) { given.Policy = core.Policy{} }, "INVALID"},
		{func(given *core.Settings) { given.Policy.ID = "other" }, "INVALID"},
		{func(given *core.Settings) { given.Policy.Approve = []libauthpol.Rule{{Role: "a", Target: "b"}} }, "INVALID"},
		{func(given *core.Settings) { given.Policy.Facilities = []loader.Facility{{Service: "a"}} }, "INVALID"},
		{func(given *core.Settings) { given.Releases = append(given.Releases, given.Releases[0]) }, "INVALID"},
		{func(given *core.Settings) { given.Releases[0].Interface = "" }, "INVALID"},
		{func(given *core.Settings) { given.Releases[0].Contract.Version = "" }, "INVALID"},
		{func(given *core.Settings) { given.Releases[0].Bundle = nil }, "INVALID"},
		{func(given *core.Settings) { given.Releases[0].Bundle = append(given.Releases[0].Bundle, ' ') }, "INVALID"},
	}

	live, system := powered()
	epoch := started(t, live, sound, emptyPlan())

	for _, broken := range cases {
		given := desktopSettings(t)
		broken.breaking(&given)

		refusedStart := core.New(system, adapters.Encoding{})
		_, err := refusedStart.Start(given, emptyPlan())
		test.Expect(t, err, broken.want)
		_, err = live.Start(given, emptyPlan())
		test.Expect(t, err, "CONFLICT")
		_, err = refusedStart.Deliver("Focus", []byte("{}"))
		test.Expect(t, err, "CLOSED")

		if len(system.Spawned) > 0 {
			t.Fatal(system.Spawned)
		}
	}

	test.Expect(t, live.Shutdown(epoch), "ok")
}

func Test_b01_b07_a_second_start_conflicts_and_a_stale_epoch_is_closed(t *testing.T) {
	controller, _ := powered()
	epoch := started(t, controller, desktopSettings(t), emptyPlan())
	_, err := controller.Start(desktopSettings(t), emptyPlan())
	test.Expect(t, err, "CONFLICT")
	test.Expect(t, controller.Shutdown(epoch), "ok")
	test.Expect(t, controller.Shutdown(epoch), "CLOSED")

	if next := started(t, controller, desktopSettings(t), emptyPlan()); next == epoch {
		t.Fatal(next)
	}
}

func Test_b02_b06_an_unrelated_choice_prevents_startup_and_leaves_nothing_running(t *testing.T) {
	controller, system := powered()
	files := values.Contract{Service: "os.files#Files", Version: "0.5.0", Pin: "sha256:none"}
	requested := emptyPlan()
	requested.Roles = []values.Contract{files}
	requested.Choices = []core.Choice{{Role: files, Module: "sha256:unrelated"}}
	_, err := controller.Start(desktopSettings(t), requested)
	test.Expect(t, err, "INVALID")

	if len(system.Spawned) > 0 {
		t.Fatal(system.Spawned)
	}

	_, err = controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "CLOSED")
	started(t, controller, desktopSettings(t), emptyPlan())
}

func Test_b02_a_policy_naming_a_facility_the_platform_lacks_prevents_startup(t *testing.T) {
	policy := `{"id": "desktop", "approve": [], "facilities": [{"service": "os.missing#Screen", "role": "os.display#Display"}]}`
	controller, _ := powered()
	_, err := controller.Start(settingsWith(t, policy), emptyPlan())
	test.Expect(t, err, "UNSUPPORTED")
}

func Test_d02_deliver_reaches_only_a_live_display_manager_and_never_opens_the_desktop(t *testing.T) {
	controller, _ := powered()
	_, err := controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "CLOSED")
	started(t, controller, desktopSettings(t), emptyPlan())

	attempts := []struct {
		operation string
		input     string
		want      string
	}{
		{"OpenDesktop", "{}", "INVALID"},
		{"Finish", "{}", "MISSING"},
		{"Focus", "[1]", "INVALID"},
		{"Focus", "{}", "MISSING"},
	}

	for _, attempt := range attempts {
		_, err := controller.Deliver(attempt.operation, []byte(attempt.input))
		test.Expect(t, err, attempt.want)
	}
}

func Test_b03_initialize_receives_the_policy_and_the_capacity_the_profile_declares_before_any_seed_is_staged(
	t *testing.T,
) {
	controller, system := powered()
	test.Expect(t, system.Stage(loader.Staged{}), "CLOSED")
	epoch := started(t, controller, desktopSettings(t), desktopPlan(t))

	var declared struct {
		Clock struct {
			Interrupt uint64 `toml:"interrupt-ticks"`
		} `toml:"clock"`

		Transport struct {
			Queue   int `toml:"queue-capacity"`
			Payload int `toml:"max-payload-bytes"`
		} `toml:"transport"`

		Limits values.Limits `toml:"limits"`

		Capacity struct {
			Memory   uint64 `toml:"memory-bytes"`
			Threads  int    `toml:"threads"`
			Calls    int    `toml:"outstanding-calls"`
			Leases   int    `toml:"leases"`
			Reserved int    `toml:"control-reserve-threads"`
		} `toml:"capacity"`
	}

	if err := toml.Unmarshal(shipped(t, "os/etc/profile.toml"), &declared); err != nil {
		t.Fatal(err)
	}

	want := core.Capacity{
		Limits:           declared.Limits,
		MemoryBytes:      declared.Capacity.Memory,
		Threads:          declared.Capacity.Threads,
		OutstandingCalls: declared.Capacity.Calls,
		Leases:           declared.Capacity.Leases,
		ControlThreads:   declared.Capacity.Reserved,
		Queue:            declared.Transport.Queue,
		MaxPayloadBytes:  declared.Transport.Payload,
		Budget:           declared.Clock.Interrupt,
	}

	if system.Policy != "desktop" || system.Capacity != want || want.ControlThreads == 0 {
		t.Fatal(system.Policy, system.Capacity, want)
	}

	test.Expect(t, controller.Shutdown(epoch), "ok")
	test.Expect(t, system.Stage(loader.Staged{}), "CLOSED")
}

func Test_a_run_without_a_supervisor_or_journal_drops_its_faults_and_runs_the_kernel(t *testing.T) {
	controller, system := powered()
	requested := desktopPlan(t)
	system.know(t, requested.Seeds)
	started(t, controller, desktopSettings(t), requested)
	_, err := controller.Deliver("crash", []byte("{}"))
	test.Expect(t, err, "UNKNOWN")
	_, err = controller.Advance(10)
	test.Expect(t, err, "ok")
}
