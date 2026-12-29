package loader_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
	"topsinoty.com/modules/libauthpol"
)

func Test_s05_each_program_invocation_runs_in_a_process_of_its_own_that_ends_with_its_call(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Approved[libauthpol.Rule{Role: "demo#B", Target: loader.Program, Action: "Run"}] = true
	program, _ := loading.Load(artifact(spec{name: "program", exports: []string{"Program"}, threads: 2}))
	loading.Load(artifact(spec{
		name:    "shell",
		imports: []imported{{service: "Program"}},
		exports: []string{"B"},
		needs:   []values.Need{{Target: loader.Program, Action: "Run"}},
		threads: 4,
	}))

	instance, _ := loading.Require(contract("B"), system(booted, platform))

	consumer, _ := loading.Locate(instance)

	for range 2 {
		caller, _ := live(booted).ForkThread(kernel.Loader, consumer, "shell#main", []byte("{}"), platform)

		failure := live(
			booted,
		).Route(consumer, caller, iface("Program"), "Run", []byte(`{"arguments":["", "x", ""],"program":"program"}`), platform)

		if failure.Failed {
			t.Fatal(failure.String())
		}
	}

	service := system(booted, platform)

	for range 2 {
		asked, waiting, _ := service.Receive()

		if !waiting || asked.Service != loader.Program {
			t.Fatal(asked)
		}

		test.Expect(t, loading.Run(asked, service), "ok")
	}

	if _, waiting, _ := service.Receive(); waiting || len(loading.Faulted(service)) > 0 {
		t.Fatal("asked again")
	}

	var providers []string

	for _, call := range live(booted).Calls {
		providers = append(providers, call.Provider)
	}

	if len(providers) != 2 || providers[0] == providers[1] {
		t.Fatal(providers)
	}

	if live(booted).Processes[providers[0]].Domain == live(booted).Processes[providers[1]].Domain {
		t.Fatal("shared domain")
	}

	for _, found := range loading.Instances {
		if slices.Contains(providers, found.Process) {
			t.Fatal(found)
		}
	}

	run(booted, platform)

	if len(live(booted).Calls) != 0 {
		t.Fatal(live(booted).Calls)
	}

	faulted := loading.Faulted(service)

	if !slices.Equal(faulted, []string{program, program}) {
		t.Fatal(faulted)
	}

	if faulted := loading.Faulted(service); len(faulted) > 0 || len(loading.Invocations) > 0 {
		t.Fatal(faulted, loading.Invocations)
	}

	for _, provider := range providers {
		if live(booted).Processes[provider].End == nil {
			t.Fatal(provider)
		}
	}
}

func Test_s05_a_name_no_program_or_several_programs_carry_is_refused_without_a_process(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Approved[libauthpol.Rule{Role: "demo#B", Target: loader.Program, Action: "Run"}] = true
	loading.Load(artifact(spec{name: "twin", exports: []string{"Program"}, threads: 2}))
	loading.Load(artifact(spec{name: "twin", exports: []string{"Program", "C"}, threads: 2}))
	loading.Load(artifact(spec{name: "service", exports: []string{"D"}, threads: 2}))
	loading.Load(artifact(spec{
		name:    "shell",
		imports: []imported{{service: "Program"}},
		exports: []string{"B"},
		needs:   []values.Need{{Target: loader.Program, Action: "Run"}},
		threads: 4,
	}))

	instance, _ := loading.Require(contract("B"), system(booted, platform))
	consumer, _ := loading.Locate(instance)

	caller, _ := live(booted).ForkThread(kernel.Loader, consumer, "shell#main", []byte("{}"), platform)

	for name, want := range map[string]string{"absent": "MISSING", "service": "MISSING", "twin": "CONFLICT", "": "INVALID"} {
		live(
			booted,
		).Route(consumer, caller, iface("Program"), "Run", []byte(`{"arguments":[],"program":"`+name+`"}`), platform)
		before := platform.domains
		platform.answers = nil
		service := system(booted, platform)
		asked, _, _ := service.Receive()
		test.Expect(t, loading.Run(asked, service), want)
		test.Expect(t, service.Answer(asked.Call, []byte(want)), "ok")

		if platform.domains != before || len(live(booted).Calls) > 0 ||
			!slices.Equal(platform.answers, []string{want}) {
			t.Fatal(name, platform.domains, platform.answers)
		}
	}
}

func Test_s05_other_exports_of_a_program_keep_their_shared_process(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(spec{name: "both", exports: []string{"Program", "B"}, threads: 2}))
	loading.Load(artifact(spec{
		name:    "consumer",
		imports: []imported{{service: "B"}},
		exports: []string{"C"},
		needs:   []values.Need{{Target: "demo#B", Action: "Call"}},
		threads: 4,
	}))

	instance, _ := loading.Require(contract("C"), system(booted, platform))
	caller, _ := loading.Locate(instance)
	serving, _ := loading.Require(contract("B"), system(booted, platform))
	shared, _ := loading.Locate(serving)
	thread, _ := live(booted).ForkThread(kernel.Loader, caller, "consumer#main", []byte("{}"), platform)

	failure := live(booted).Route(caller, thread, iface("B"), "Call", []byte("{}"), platform)

	if failure.Failed {
		t.Fatal(failure.String())
	}

	if _, waiting, _ := system(booted, platform).Receive(); waiting {
		t.Fatal("asked the loader")
	}

	for _, call := range live(booted).Calls {
		if call.Provider != shared || call.Handler == "" {
			t.Fatal(call)
		}
	}
}

func Test_s05_d01_a_launched_program_runs_after_launch_returns_and_its_result_is_taken_once(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(spec{name: "program", exports: []string{"Program"}, threads: 2}))

	service := system(booted, platform)
	asked := []byte(`{"arguments":[],"program":"program"}`)
	process, failure := loading.Launch(asked, service)
	test.Expect(t, failure, "ok")

	if finished, _ := loading.Finished(service); len(finished) > 0 {
		t.Fatal(finished)
	}

	run(booted, platform)

	finished, _ := loading.Finished(service)

	if len(finished) != 1 || finished[0].Process != process || len(finished[0].Outcome) == 0 {
		t.Fatal(finished)
	}

	if again, _ := loading.Finished(service); len(again) > 0 {
		t.Fatal(again)
	}

	_, failure = loading.Launch([]byte(`{"arguments":[],"program":"absent"}`), service)
	test.Expect(t, failure, "MISSING")
}

func Test_d01_cancel_stops_only_a_launched_program_that_still_runs(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(spec{name: "program", exports: []string{"Program"}, threads: 2}))
	loading.Load(artifact(spec{name: "service", exports: []string{"B"}}))

	service := system(booted, platform)
	instance, _ := loading.Require(contract("B"), service)
	other, _ := loading.Locate(instance)
	_, failure := loading.Cancel(other, service)
	test.Expect(t, failure, "MISSING")

	process, _ := loading.Launch([]byte(`{"arguments":[],"program":"program"}`), service)
	_, failure = loading.Cancel(process, service)
	test.Expect(t, failure, "ok")

	if ended, _ := service.Wait(process); ended.End != values.Killed || len(loading.Faulted(service)) > 0 {
		t.Fatal(ended)
	}

	_, failure = loading.Cancel(process, service)
	test.Expect(t, failure, "MISSING")

	if finished, _ := loading.Finished(service); len(finished) != 1 {
		t.Fatal(finished)
	}
}
