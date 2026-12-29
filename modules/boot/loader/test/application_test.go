package loader_test

import (
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func (platform *fake) finishes() int {
	count := 0

	for _, entry := range platform.entered {
		if strings.HasPrefix(entry, "os.application#Finish ") {
			count++
		}
	}

	return count
}

func windowed(t *testing.T, loading *loader.Loader) (string, string) {
	t.Helper()
	stage(t, loading, spec{name: "desk", exports: []string{"D"}, threads: 1})
	stage(t, loading, spec{name: "app", exports: []string{"Application"}, threads: 4})
	stage(t, loading, spec{name: "program", exports: []string{"Program"}, threads: 3})

	instance, err := loading.Require(contract("D"))
	test.Expect(t, err, "ok")
	desk, err := loading.Locate(instance)
	test.Expect(t, err, "ok")
	app, err := loading.Open(desk, "app")
	test.Expect(t, err, "ok")

	return desk, app
}

func Test_s05_d01_a_launched_program_runs_after_launch_returns_and_its_result_is_sent_once(t *testing.T) {
	loading, booted, platform := assembled(t)
	_, app := windowed(t, loading)

	process, err := loading.Launch(app, "program", []byte("{}"))
	test.Expect(t, err, "ok")

	if moved, _ := loading.Reap(); moved || platform.finishes() > 0 {
		t.Fatal(platform.entered)
	}

	run(booted, platform)

	moved, err := loading.Reap()
	test.Expect(t, err, "ok")

	want := `os.application#Finish {"process":"` + process + `","outcome":"FAILED"}`

	if !moved || !slices.Contains(platform.entered, want) {
		t.Fatal(platform.entered)
	}

	if moved, _ := loading.Reap(); moved || platform.finishes() != 1 {
		t.Fatal(platform.entered)
	}

	_, err = loading.Launch(app, "absent", []byte("{}"))
	test.Expect(t, err, "MISSING")
}

func Test_d01_cancel_stops_only_a_launched_program_that_still_runs(t *testing.T) {
	loading, booted, platform := assembled(t)
	desk, app := windowed(t, loading)
	service := system(booted, platform)

	test.Expect(t, loading.Cancel(app, desk), "MISSING")

	process, _ := loading.Launch(app, "program", []byte("{}"))
	test.Expect(t, loading.Cancel(desk, process), "MISSING")
	test.Expect(t, loading.Cancel(app, process), "ok")

	if ended, _ := service.Wait(process); ended.End != values.Killed || len(loading.Faulted()) > 0 {
		t.Fatal(ended)
	}

	test.Expect(t, loading.Cancel(app, process), "MISSING")

	for range 2 {
		_, err := loading.Reap()
		test.Expect(t, err, "ok")
	}

	if stopped := loading.Stopped(); platform.finishes() != 1 || len(stopped) != 1 || len(loading.Stopped()) > 0 {
		t.Fatal(platform.entered, stopped)
	}
}

func Test_d05_a_call_that_ended_just_before_the_stop_is_not_unfinished_work(t *testing.T) {
	loading, booted, platform := assembled(t)
	platform.outcome = `{"ok":{}}`
	desk, app := windowed(t, loading)
	test.Expect(t, loading.Show(desk, app), "ok")
	run(booted, platform)
	test.Expect(t, loading.Cancel(desk, app), "ok")

	if stopped := loading.Stopped(); len(stopped) > 0 {
		t.Fatal(stopped)
	}
}

func Test_l06_s13_a_failed_open_leaves_nothing_behind(t *testing.T) {
	loading, booted, platform := assembled(t)
	desk, _ := windowed(t, loading)
	before := inventory(live(booted))
	limit := platform.domains
	platform.refuse = &limit

	_, err := loading.Open(desk, "app")
	test.Expect(t, err, "EXHAUSTED")

	if inventory(live(booted)) != before {
		t.Fatal(inventory(live(booted)))
	}
}

func Test_l07_s13_a_drain_ends_applications_and_launched_programs(t *testing.T) {
	loading, booted, platform := assembled(t)
	_, app := windowed(t, loading)
	_, err := loading.Launch(app, "program", []byte("{}"))
	test.Expect(t, err, "ok")
	test.Expect(t, loading.Drain(), "ok")

	if alive := inventory(live(booted))[0]; alive != 0 {
		t.Fatal(alive, platform.entered)
	}
}

func Test_s05_a_result_for_a_program_that_launched_another_is_dropped(t *testing.T) {
	loading, _, platform := assembled(t)
	_, app := windowed(t, loading)
	first, err := loading.Launch(app, "program", []byte("{}"))
	test.Expect(t, err, "ok")

	second, err := loading.Launch(first, "program", []byte("{}"))
	test.Expect(t, err, "ok")
	test.Expect(t, loading.Cancel(first, second), "ok")

	sent := len(platform.entered)
	_, err = loading.Reap()
	test.Expect(t, err, "ok")

	if len(platform.entered) != sent {
		t.Fatal(platform.entered[sent:])
	}
}
