package loader_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/boot/kernel"
	"topsinoty.com/modules/boot/loader"
)

func template(epoch *kernel.Epoch) string {
	for _, link := range epoch.Links {
		return link.Provider
	}
	return ""
}

func Test_s05_each_program_invocation_runs_in_a_process_of_its_own_that_ends_with_its_call(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Approved[loader.Approval{Role: "demo#B", Target: loader.Program, Action: "Run"}] = true
	program, _ := loading.Load(artifact(spec{name: "program", exports: []string{"Program"}, threads: 2}))
	loading.Load(artifact(spec{name: "shell", imports: []imported{{service: "Program"}}, exports: []string{"B"}, needs: []kernel.Need{{Target: loader.Program, Action: "Run"}}, threads: 4}))
	instance, _ := loading.Require(contract("B"), live(booted), platform)
	consumer, _ := loading.Locate(instance)
	templated := template(live(booted))
	for range 2 {
		caller, _ := live(booted).ForkThread(kernel.Loader, consumer, "shell#main", []byte("{}"), platform)
		turn, failure := live(booted).Route(consumer, caller, iface("Program"), "Run", []byte(`{"arguments":["", "x", ""]}`), platform)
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
	if len(providers) != 2 || providers[0] == providers[1] || slices.Contains(providers, templated) {
		t.Fatal(providers, templated)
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
	if live(booted).Processes[templated].End != nil {
		t.Fatal("template ended")
	}
}

func Test_s05_only_program_calls_leave_the_template_and_other_exports_keep_their_process(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(spec{name: "both", exports: []string{"Program", "B"}, threads: 2}))
	loading.Load(artifact(spec{name: "consumer", imports: []imported{{service: "B"}}, exports: []string{"C"}, needs: []kernel.Need{{Target: "demo#B", Action: "Call"}}, threads: 4}))
	instance, _ := loading.Require(contract("C"), live(booted), platform)
	caller, _ := loading.Locate(instance)
	templated := template(live(booted))
	thread, _ := live(booted).ForkThread(kernel.Loader, caller, "consumer#main", []byte("{}"), platform)
	turn, failure := live(booted).Route(caller, thread, iface("B"), "Call", []byte("{}"), platform)
	if failure.Failed || turn.Delivery != nil || len(live(booted).Unbound()) > 0 {
		t.Fatal(reason(failure), live(booted).Unbound())
	}
	for _, call := range live(booted).Calls {
		if call.Provider != templated || call.Handler == "" {
			t.Fatal(call)
		}
	}
}
