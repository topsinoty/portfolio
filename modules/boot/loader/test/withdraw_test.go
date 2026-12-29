package loader_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/kernel/kernel"
)

func Test_l07_deactivate_refuses_a_required_provider_but_not_an_optional_one(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	service := system(booted, platform)
	loading.Load(artifact(single))
	loading.Load(artifact(spec{
		name:    "b",
		imports: []imported{{service: "A", optional: true}},
		exports: []string{"B"},
		threads: 1,
	}))

	_, failure := loading.Require(contract("B"), service)
	test.Expect(t, failure, "ok")

	provider, _ := loading.Require(contract("A"), service)
	process, _ := loading.Locate(provider)
	test.Expect(t, loading.Deactivate(provider, service), "ok")

	_, failure = loading.Locate(provider)
	test.Expect(t, failure, "MISSING")

	run(booted, platform)

	if live(booted).Processes[process].End == nil {
		t.Fatal("withdrawn provider kept")
	}
}

func Test_l07_deactivate_lets_an_admitted_call_finish_before_the_process_ends(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	service := system(booted, platform)
	loading.Load(artifact(single))

	provider, _ := loading.Require(contract("A"), service)
	process, _ := loading.Locate(provider)
	live(booted).Calls["held"] = &kernel.Call{Consumer: "other", Provider: process, Delivered: true}
	test.Expect(t, loading.Deactivate(provider, service), "ok")
	run(booted, platform)

	if live(booted).Processes[process].End != nil {
		t.Fatal("stopped before its call finished")
	}

	delete(live(booted).Calls, "held")
	run(booted, platform)

	if live(booted).Processes[process].End == nil {
		t.Fatal("drained provider kept")
	}
}
