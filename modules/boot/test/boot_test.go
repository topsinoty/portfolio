package boot_test

import (
	"bytes"
	"slices"
	"strings"
	"testing"

	"github.com/BurntSushi/toml"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_f02_the_core_boots_and_shuts_down_with_no_seeds_and_no_roles(t *testing.T) {
	controller, platform := powered()

	epoch := started(t, controller, desktopSettings(t), emptyPlan())

	if !strings.HasPrefix(epoch, "epoch-") {
		t.Fatal(epoch)
	}

	test.Expect(t, controller.Shutdown(epoch), "ok")

	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}
}

func Test_f06_a_profile_missing_a_mandatory_bound_fails_closed(t *testing.T) {
	broken := desktopSettings(t)
	broken.Profile = bytes.Replace(broken.Profile, []byte("interrupt-ticks = 50"), []byte{}, 1)
	_, err := boot.New((&fake{}).system()).Start(broken, emptyPlan())
	test.Expect(t, err, "UNSUPPORTED")
	_, err = boot.New((&fake{interruptTicks: 500}).system()).Start(desktopSettings(t), emptyPlan())
	test.Expect(t, err, "UNSUPPORTED")
}

func Test_b02_v02_a_malformed_setting_prevents_startup_and_never_touches_a_live_epoch(t *testing.T) {
	sound := desktopSettings(t)
	first := bytes.Index(sound.Catalog, []byte("{"))
	twice := slices.Concat(
		sound.Catalog[:first],
		sound.Catalog[first:bytes.IndexByte(sound.Catalog, '}')+1],
		[]byte(","),
		sound.Catalog[first:],
	)

	cases := []struct {
		given boot.Settings
		want  string
	}{
		{boot.Settings{Policy: sound.Policy, Catalog: sound.Catalog, Bundles: sound.Bundles}, "UNSUPPORTED"},
		{
			boot.Settings{
				Profile: append(slices.Clone(sound.Profile), "unread = 1\n"...),
				Policy:  sound.Policy,
				Catalog: sound.Catalog,
				Bundles: sound.Bundles,
			},
			"UNSUPPORTED",
		},
		{
			boot.Settings{
				Profile: []byte("id = ["),
				Policy:  sound.Policy,
				Catalog: sound.Catalog,
				Bundles: sound.Bundles,
			},
			"UNSUPPORTED",
		},
		{boot.Settings{Profile: sound.Profile, Catalog: sound.Catalog, Bundles: sound.Bundles}, "INVALID"},
		{
			boot.Settings{
				Profile: sound.Profile,
				Policy:  bytes.Replace(sound.Policy, []byte("{"), []byte(`{"permit": [],`), 1),
				Catalog: sound.Catalog,
				Bundles: sound.Bundles,
			},
			"INVALID",
		},
		{
			boot.Settings{
				Profile: sound.Profile,
				Policy:  bytes.Replace(sound.Policy, []byte(`"id": "desktop"`), []byte(`"id": "other"`), 1),
				Catalog: sound.Catalog,
				Bundles: sound.Bundles,
			},
			"INVALID",
		},
		{
			boot.Settings{
				Profile: sound.Profile,
				Policy:  append(slices.Clone(sound.Policy), '}'),
				Catalog: sound.Catalog,
				Bundles: sound.Bundles,
			},
			"INVALID",
		},
		{boot.Settings{Profile: sound.Profile, Policy: sound.Policy, Bundles: sound.Bundles}, "INVALID"},
		{
			boot.Settings{Profile: sound.Profile, Policy: sound.Policy, Catalog: []byte(`[{"service":"a"}]`)},
			"INVALID",
		},
		{
			boot.Settings{
				Profile: sound.Profile,
				Policy:  sound.Policy,
				Catalog: twice,
				Bundles: append(slices.Clone(sound.Bundles), sound.Bundles[0]),
			},
			"INVALID",
		},
	}

	damaged := slices.Clone(sound.Bundles)

	damaged[0] = append(slices.Clone(damaged[0]), ' ')

	for _, bundles := range [][][]byte{{}, sound.Bundles[1:], damaged, append(slices.Clone(sound.Bundles), []byte("extra"))} {
		given := sound
		given.Bundles = bundles
		_, err := boot.New((&fake{}).system()).Start(given, emptyPlan())
		test.Expect(t, err, "INVALID")
	}

	live, platform := powered()
	epoch := started(t, live, sound, emptyPlan())

	for _, broken := range cases {
		refusedStart := boot.New(platform.system())
		_, err := refusedStart.Start(broken.given, emptyPlan())
		test.Expect(t, err, broken.want)
		_, err = live.Start(broken.given, emptyPlan())
		test.Expect(t, err, "CONFLICT")
		_, err = refusedStart.Deliver("Focus", []byte("{}"))
		test.Expect(t, err, "CLOSED")

		if platform.domains != 0 {
			t.Fatal(platform.domains)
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
	controller, platform := powered()
	files := values.Contract{Service: "os.files#Files", Version: "0.4.0", Pin: "sha256:none"}
	requested := emptyPlan()
	requested.Roles = []values.Contract{files}
	requested.Choices = []boot.Choice{{Role: files, Artifact: "sha256:unrelated"}}
	_, err := controller.Start(desktopSettings(t), requested)
	test.Expect(t, err, "INVALID")

	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}

	_, err = controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "CLOSED")
	started(t, controller, desktopSettings(t), emptyPlan())
}

func Test_b02_a_policy_naming_a_facility_the_platform_lacks_prevents_startup(t *testing.T) {
	policy := `{"id": "desktop", "approve": [], "facilities": [{"service": "os.missing#Screen", "role": "os.display#Display"}]}`
	_, err := boot.New((&fake{}).system()).Start(trapSettings(t, policy), emptyPlan())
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
		{"Finish", "{}", "INVALID"},
		{"Focus", "[1]", "INVALID"},
		{"Focus", "{}", "MISSING"},
	}

	for _, attempt := range attempts {
		_, err := controller.Deliver(attempt.operation, []byte(attempt.input))
		test.Expect(t, err, attempt.want)
	}
}

func Test_b03_initialize_establishes_policy_accounting_and_a_control_path_that_progresses_under_saturation(
	t *testing.T,
) {
	controller, platform := powered()

	if _, err := platform.system().Kernel.Epoch(); err == nil {
		t.Fatal("epoch before start")
	}

	epoch := started(t, controller, desktopSettings(t), emptyPlan())

	var declared struct {
		Capacity struct {
			Threads  int `toml:"threads"`
			Reserved int `toml:"control-reserve-threads"`
		} `toml:"capacity"`
	}

	if err := toml.Unmarshal(shipped(t, "os/etc/profile.toml"), &declared); err != nil {
		t.Fatal(err)
	}

	live, _ := platform.system().Kernel.Epoch()

	if live.Policy != "desktop" || live.Capacity.Threads != declared.Capacity.Threads ||
		declared.Capacity.Reserved == 0 {
		t.Fatal(live.Policy, live.Capacity)
	}

	staged := values.Staged{
		Module:  "m",
		Profile: "browser-component",
		Image:   []byte("i"),
		Limits:  live.Capacity.Limits,
	}

	test.Expect(t, platform.system().Stage(staged), "ok")

	spawned := 0

	for {
		if _, err := live.Spawn(kernel.Loader, staged.Module, platform); err != nil {
			test.Expect(t, err, "EXHAUSTED")

			break
		}

		spawned++
	}

	if spawned != declared.Capacity.Threads-declared.Capacity.Reserved {
		t.Fatal(spawned)
	}

	test.Expect(t, controller.Shutdown(epoch), "ok")

	if _, err := platform.system().Kernel.Epoch(); err == nil {
		t.Fatal("epoch after shutdown")
	}
}

func Test_a_run_without_a_supervisor_or_journal_drops_its_faults_and_runs_the_kernel(t *testing.T) {
	controller, platform := powered()
	started(t, controller, desktopSettings(t), desktopPlan(t))
	platform.traps = []scriptedTrap{{}}
	_, err := controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "UNKNOWN")
	_, err = controller.Advance(10)
	test.Expect(t, err, "ok")
}
