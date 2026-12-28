package loader_test

import (
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/bootloader/loader"
	"topsinoty.com/modules/libauthpol"
)

func Test_s05_each_program_invocation_runs_in_a_process_of_its_own_that_ends_with_its_call(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Approved[libauthpol.Rule{Role: "demo#B", Target: loader.Program, Action: "Run"}] = true
	program, _ := loading.Load(artifact(spec{name: "program", exports: []string{"Program"}, threads: 2}))
	loading.Load(artifact(spec{name: "shell", imports: []imported{{service: "Program"}}, exports: []string{"B"}, needs: []kernel.Need{{Target: loader.Program, Action: "Run"}}, threads: 4}))
	instance, _ := loading.Require(contract("B"), live(booted), platform)
	consumer, _ := loading.Locate(instance)
	for range 2 {
		caller, _ := live(booted).ForkThread(kernel.Loader, consumer, "shell#main", []byte("{}"), platform)
		turn, failure := live(booted).Route(consumer, caller, iface("Program"), "Run", []byte(`{"arguments":["", "x", ""],"program":"program"}`), platform)
		if failure.Failed || turn.Delivery != nil {
			t.Fatal(reason(failure))
		}
	}
	if len(live(booted).Unbound()) != 2 {
		t.Fatal(live(booted).Unbound())
	}
	if faulted, failure := loading.Invoke(live(booted), platform); failure.Failed || len(faulted) > 0 {
		t.Fatal(faulted)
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
	faulted, _ := loading.Invoke(live(booted), platform)
	if !slices.Equal(faulted, []string{program, program}) {
		t.Fatal(faulted)
	}
	if faulted, _ := loading.Invoke(live(booted), platform); len(faulted) > 0 || len(loading.Invocations) > 0 {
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
	loading.Load(artifact(spec{name: "shell", imports: []imported{{service: "Program"}}, exports: []string{"B"}, needs: []kernel.Need{{Target: loader.Program, Action: "Run"}}, threads: 4}))
	instance, _ := loading.Require(contract("B"), live(booted), platform)
	consumer, _ := loading.Locate(instance)
	caller, _ := live(booted).ForkThread(kernel.Loader, consumer, "shell#main", []byte("{}"), platform)
	for name, want := range map[string]string{"absent": "MISSING", "service": "MISSING", "twin": "CONFLICT", "": "INVALID"} {
		live(booted).Route(consumer, caller, iface("Program"), "Run", []byte(`{"arguments":[],"program":"`+name+`"}`), platform)
		before := platform.domains
		platform.answers = nil
		if _, failure := loading.Invoke(live(booted), platform); failure.Failed {
			t.Fatal(reason(failure))
		}
		if platform.domains != before || len(live(booted).Calls) > 0 || len(platform.answers) != 1 || !strings.Contains(platform.answers[0], want) {
			t.Fatal(name, platform.domains, platform.answers)
		}
	}
}

func Test_s05_other_exports_of_a_program_keep_their_shared_process(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(spec{name: "both", exports: []string{"Program", "B"}, threads: 2}))
	loading.Load(artifact(spec{name: "consumer", imports: []imported{{service: "B"}}, exports: []string{"C"}, needs: []kernel.Need{{Target: "demo#B", Action: "Call"}}, threads: 4}))
	instance, _ := loading.Require(contract("C"), live(booted), platform)
	caller, _ := loading.Locate(instance)
	serving, _ := loading.Require(contract("B"), live(booted), platform)
	shared, _ := loading.Locate(serving)
	thread, _ := live(booted).ForkThread(kernel.Loader, caller, "consumer#main", []byte("{}"), platform)
	turn, failure := live(booted).Route(caller, thread, iface("B"), "Call", []byte("{}"), platform)
	if failure.Failed || turn.Delivery != nil || len(live(booted).Unbound()) > 0 {
		t.Fatal(reason(failure), live(booted).Unbound())
	}
	for _, call := range live(booted).Calls {
		if call.Provider != shared || call.Handler == "" {
			t.Fatal(call)
		}
	}
}
