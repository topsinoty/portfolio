package loader_test

import (
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/bootloader/loader"
	"topsinoty.com/modules/bootloader/loader/component"
)

var single = spec{name: "a", exports: []string{"A"}, threads: 1}

func inventory(epoch *kernel.Epoch) [4]int {
	alive := 0
	for _, process := range epoch.Processes {
		if process.End == nil {
			alive++
		}
	}
	return [4]int{alive, len(epoch.Grants), len(epoch.Links), len(epoch.Leases)}
}

func Test_l03_an_absent_optional_provider_is_observable_and_does_not_block_activation(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(single))
	loading.Load(artifact(spec{name: "b", imports: []imported{{service: "A"}, {service: "D", optional: true}}, exports: []string{"B"}, threads: 1}))
	instance, failure := loading.Require(contract("B"), live(booted), platform)
	expect(t, failure, "ok")
	process, _ := loading.Locate(instance)
	var aliases []string
	for route := range live(booted).Links {
		if route.Consumer == process {
			aliases = append(aliases, route.Alias)
		}
	}
	if !slices.Equal(aliases, []string{iface("A")}) {
		t.Fatal(aliases)
	}
}

func Test_l05_repeated_activation_returns_the_one_published_instance(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	module, _ := loading.Load(artifact(single))
	first, _ := loading.Activate(module, live(booted), platform)
	after := inventory(live(booted))
	again, _ := loading.Activate(module, live(booted), platform)
	required, _ := loading.Require(contract("A"), live(booted), platform)
	if again != first || required != first || inventory(live(booted)) != after || len(loading.Instances) != 1 || platform.domains != 1 {
		t.Fatal(first, again, required, inventory(live(booted)), platform.domains)
	}
}

func Test_l06_a_failed_activation_leaves_no_trace_and_earlier_services_stand(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(single))
	provider, _ := loading.Require(contract("A"), live(booted), platform)
	loading.Load(artifact(spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, needs: []kernel.Need{{Target: "demo#A", Action: "Call"}}, threads: 1}))
	before := inventory(live(booted))
	limit := platform.domains
	platform.refuse = &limit
	_, failure := loading.Require(contract("B"), live(booted), platform)
	expect(t, failure, "EXHAUSTED")
	if inventory(live(booted)) != before || len(loading.Instances) != 1 || loading.Instances[provider] == nil {
		t.Fatal(inventory(live(booted)), loading.Instances)
	}
	process, _ := loading.Locate(provider)
	if live(booted).Processes[process].End != nil {
		t.Fatal("provider ended")
	}
}

func Test_m05_staging_implies_no_process_or_authority_and_a_missing_provider_is_reported(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	_, failure := loading.Load(artifact(spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, needs: []kernel.Need{{Target: "demo#A", Action: "Call"}}, threads: 1}))
	expect(t, failure, "ok")
	if inventory(live(booted)) != [4]int{} {
		t.Fatal(inventory(live(booted)))
	}
	_, failure = loading.Require(contract("B"), live(booted), platform)
	expect(t, failure, "MISSING")
	if inventory(live(booted)) != [4]int{} || platform.domains != 0 || len(loading.Staged) != 1 {
		t.Fatal(inventory(live(booted)), platform.domains, loading.Staged)
	}
}

func Test_m03_m04_a_service_a_command_and_a_driver_are_admitted_from_bytes_alone_by_one_path(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Facilities[loader.Facility{Service: "demo#F", Role: "demo#C"}] = true
	specs := []spec{
		{name: "service", exports: []string{"A", "B"}, threads: 1},
		{name: "command", exports: []string{"D"}, threads: 1},
		{name: "driver", imports: []imported{{service: "F"}}, exports: []string{"C"}, threads: 1},
	}
	for _, described := range specs {
		_, failure := loading.Load(artifact(described))
		expect(t, failure, "ok")
	}
	for _, role := range []string{"A", "B", "D", "C"} {
		_, failure := loading.Require(contract(role), live(booted), platform)
		expect(t, failure, "ok")
	}
	if len(loading.Instances) != 3 {
		t.Fatal(loading.Instances)
	}
}

func Test_c06_changing_any_one_field_of_a_contract_reference_is_refused_never_substituted(t *testing.T) {
	loading := fresh()
	image := component.Image([]string{}, []string{iface("A")}, 0)
	exact := manifest(single, image)
	expect(t, inspected(loading, loader.Pack(image, []byte(exact), [][]byte{bundle("A")})), "ok")
	found := contract("A")
	changes := [][2]string{
		{"service = '" + found.Service + "'", "service = 'demo#B'"},
		{"version = '" + found.Version + "'", "version = '2'"},
		{"pin = '" + found.Pin + "'", "pin = '" + contract("B").Pin + "'"},
	}
	for _, change := range changes {
		if !strings.Contains(exact, change[0]) {
			t.Fatal(change[0])
		}
		changed := strings.Replace(exact, change[0], change[1], 1)
		expect(t, inspected(loading, loader.Pack(image, []byte(changed), [][]byte{bundle("A")})), "INVALID")
	}
}

func Test_l10_a_dead_provider_is_withdrawn_its_mandatory_consumers_wait_and_optional_ones_progress(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(single))
	loading.Load(artifact(spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, threads: 1}))
	loading.Load(artifact(spec{name: "c", imports: []imported{{service: "A", optional: true}}, exports: []string{"C"}, threads: 1}))
	b, _ := loading.Require(contract("B"), live(booted), platform)
	c, _ := loading.Require(contract("C"), live(booted), platform)
	a, _ := loading.Require(contract("A"), live(booted), platform)
	provider, _ := loading.Locate(a)
	waiting, _ := loading.Locate(b)
	independent, _ := loading.Locate(c)
	expect(t, live(booted).End(provider, kernel.Faulted, platform), "ok")
	expect(t, loading.Sweep(live(booted)), "ok")
	if !live(booted).Processes[waiting].Suspended || live(booted).Processes[independent].Suspended {
		t.Fatal("suspension")
	}
	for _, link := range live(booted).Links {
		if link.Provider == provider {
			t.Fatal(link)
		}
	}
	_, failure := loading.Locate(a)
	expect(t, failure, "MISSING")
	if ended, _ := live(booted).Wait(kernel.Loader, provider); ended == nil || ended.End != kernel.Faulted || ended.Code != nil {
		t.Fatal(ended)
	}
	successor, _ := loading.Require(contract("A"), live(booted), platform)
	process, _ := loading.Locate(successor)
	if successor == a || live(booted).Processes[process].End != nil {
		t.Fatal(successor, a)
	}
}
