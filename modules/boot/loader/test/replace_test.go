package loader_test

import (
	"errors"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

var (
	successorSpec = spec{name: "a2", exports: []string{"A"}, threads: 1}
	consumerSpec  = spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, threads: 1}
)

func bound(t *testing.T) (*loader.Loader, *kernel.Kernel, *fake, string, string) {
	t.Helper()

	loading, booted, platform := fresh(), epoch(t), &fake{}
	stage(t, loading, single)
	stage(t, loading, consumerSpec)

	_, err := loading.Require(contract("B"), system(booted, platform))
	test.Expect(t, err, "ok")

	provider, consumer := "", ""

	for id, found := range loading.Instances {
		if found.Exports[0].Service == "demo#A" {
			provider = id
		}
	}

	run(booted, platform)

	for _, found := range loading.Instances {
		if len(found.Required) > 0 {
			consumer = found.Process
		}
	}

	return loading, booted, platform, provider, consumer
}

func route(epoch *kernel.Epoch, consumer string) string {
	for found, link := range epoch.Links {
		if found.Consumer == consumer {
			return link.Provider
		}
	}

	return ""
}

func Test_l08_replace_is_busy_under_an_exclusive_lease_and_a_failed_candidate_keeps_the_previous_provider(
	t *testing.T,
) {
	loading, booted, platform, provider, consumer := bound(t)
	old, _ := loading.Locate(provider)
	lease, _ := live(booted).Reserve(kernel.Loader, old, "display", 1)
	alive := inventory(live(booted))[0]
	test.Expect(t, loading.Replace(provider, artifact(successorSpec), "", 100, system(booted, platform)), "ok")
	run(booted, platform)

	refused, _ := loading.Settle(1, system(booted, platform))

	if len(refused) != 1 || !errors.Is(refused[0].Err, values.Busy) || route(live(booted), consumer) != old ||
		inventory(live(booted))[0] != alive {
		t.Fatal(refused, live(booted).Processes)
	}

	test.Expect(t, live(booted).ReleaseLease(kernel.Loader, lease), "ok")

	other := spec{name: "a3", exports: []string{"A", "B"}, threads: 1}
	test.Expect(t, loading.Replace(provider, artifact(other), "", 100, system(booted, platform)), "INVALID")
	test.Expect(t, loading.Replace(provider, artifact(successorSpec), "", 100, system(booted, platform)), "ok")

	settled, _ := loading.Settle(101, system(booted, platform))

	if len(settled) != 1 || !errors.Is(settled[0].Err, values.Timeout) {
		t.Fatal(settled)
	}

	located, _ := loading.Locate(provider)

	if route(live(booted), consumer) != old || located != old || len(loading.Choices) > 0 {
		t.Fatal(located, loading.Choices)
	}

	test.Expect(t, loading.Replace(provider, artifact(successorSpec), "", 100, system(booted, platform)), "ok")

	if route(live(booted), consumer) != old {
		t.Fatal("moved early")
	}

	run(booted, platform)
	settled, _ = loading.Settle(1, system(booted, platform))
	successor := ""

	for _, found := range settled {
		if found.Err == nil {
			successor = found.Replacement
		}
	}

	replaced, _ := loading.Locate(successor)

	if replaced == old || route(live(booted), consumer) != replaced {
		t.Fatal(replaced, old)
	}

	_, err := loading.Locate(provider)
	test.Expect(t, err, "MISSING")
	run(booted, platform)

	providers := 0

	for _, found := range loading.Instances {
		if found.Exports[0].Service == "demo#A" {
			providers++
		}

		for _, bound := range found.Providers {
			if bound == provider {
				t.Fatal(found)
			}
		}
	}

	if providers != 1 || live(booted).Processes[old].End == nil {
		t.Fatal(providers)
	}
}

func Test_l09_a_delivered_call_drains_on_the_retired_provider_while_new_calls_route_to_the_successor(
	t *testing.T,
) {
	loading, booted, platform, provider, consumer := bound(t)
	old, _ := loading.Locate(provider)
	live(booted).Calls["held"] = &kernel.Call{Consumer: consumer, Provider: old, Delivered: true}
	test.Expect(
		t,
		loading.Replace(provider, artifact(successorSpec), "waiter", 100, system(booted, platform)),
		"ok",
	)

	run(booted, platform)

	settled, _ := loading.Settle(1, system(booted, platform))

	if len(settled) != 1 || settled[0].Waiter != "waiter" {
		t.Fatal(settled)
	}

	moved := route(live(booted), consumer)

	if moved == old || live(booted).Processes[old].End != nil || live(booted).Calls["held"].Provider != old {
		t.Fatal(moved, old)
	}

	delete(live(booted).Calls, "held")
	run(booted, platform)

	if again, err := loading.Settle(2, system(booted, platform)); err != nil || len(again) > 0 {
		t.Fatal(again)
	}

	if live(booted).Processes[old].End == nil || route(live(booted), consumer) != moved {
		t.Fatal("retired provider kept")
	}
}

func Test_b06_b07_draining_stops_consumers_before_providers_after_any_number_of_replacements(t *testing.T) {
	for replacements := range 12 {
		loading, booted, platform, provider, _ := bound(t)

		for range replacements {
			test.Expect(t, loading.Replace(provider, artifact(successorSpec), "", 100, system(booted, platform)), "ok")
			run(booted, platform)

			settled, err := loading.Settle(1, system(booted, platform))
			test.Expect(t, err, "ok")

			provider = settled[0].Replacement

			run(booted, platform)
		}

		if err := loading.Drain(system(booted, platform)); err != nil || inventory(live(booted))[0] > 0 {
			t.Error(replacements, err, loading.Instances)
		}
	}
}
