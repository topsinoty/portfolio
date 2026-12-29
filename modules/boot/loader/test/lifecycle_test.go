package loader_test

import (
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

var single = spec{name: "a", exports: []string{"A"}, threads: 1}

const missing = `{"err":{"rejected":{"reason":"MISSING"}}}`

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
	loading.Load(artifact(spec{
		name:    "b",
		imports: []imported{{service: "A"}, {service: "C", optional: true}},
		exports: []string{"B"},
		needs:   []values.Need{{Target: "demo#C", Action: "Call"}},
		threads: 1,
	}))

	instance, failure := loading.Require(contract("B"), system(booted, platform))
	test.Expect(t, failure, "ok")
	test.Expect(
		t,
		live(
			booted,
		).Route(loading.Instances[instance].Process, loading.Instances[instance].Thread, iface("C"), "Call", []byte("{}"), platform),
		"ok",
	)

	if !slices.Equal(platform.answers, []string{missing}) {
		t.Fatal(platform.answers)
	}
}

func Test_l05_repeated_activation_returns_the_one_published_instance(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	module, _ := loading.Load(artifact(single))
	first, _ := loading.Activate(module, system(booted, platform))
	after := inventory(live(booted))
	again, _ := loading.Activate(module, system(booted, platform))

	required, _ := loading.Require(contract("A"), system(booted, platform))

	if again != first || required != first || inventory(live(booted)) != after ||
		len(loading.Instances) != 1 ||
		platform.domains != 1 {
		t.Fatal(first, again, required, inventory(live(booted)), platform.domains)
	}
}

func Test_l06_a_failed_activation_leaves_no_trace_and_earlier_services_stand(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(single))
	provider, _ := loading.Require(contract("A"), system(booted, platform))
	loading.Load(artifact(spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []values.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	}))

	before := inventory(live(booted))
	limit := platform.domains
	platform.refuse = &limit
	_, failure := loading.Require(contract("B"), system(booted, platform))
	test.Expect(t, failure, "EXHAUSTED")

	if inventory(live(booted)) != before || len(loading.Instances) != 1 ||
		loading.Instances[provider] == nil {
		t.Fatal(inventory(live(booted)), loading.Instances)
	}

	process, _ := loading.Locate(provider)

	if live(booted).Processes[process].End != nil {
		t.Fatal("provider ended")
	}
}

func Test_m05_staging_implies_no_process_or_authority_and_a_missing_provider_is_reported(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	_, failure := loading.Load(artifact(spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []values.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	}))

	test.Expect(t, failure, "ok")

	if inventory(live(booted)) != [4]int{} {
		t.Fatal(inventory(live(booted)))
	}

	_, failure = loading.Require(contract("B"), system(booted, platform))
	test.Expect(t, failure, "MISSING")

	if inventory(live(booted)) != [4]int{} || platform.domains != 0 || len(loading.Staged) != 1 {
		t.Fatal(inventory(live(booted)), platform.domains, loading.Staged)
	}
}

func Test_m03_m04_a_service_a_command_and_a_driver_are_admitted_from_bytes_alone_by_one_path(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Facilities = append(loading.Facilities, loader.Facility{Service: "demo#F", Role: "demo#C"})

	specs := []spec{
		{name: "service", exports: []string{"A", "B"}, threads: 1},
		{name: "command", exports: []string{"D"}, threads: 1},
		{name: "driver", imports: []imported{{service: "F"}}, exports: []string{"C"}, threads: 1},
	}

	for _, described := range specs {
		_, failure := loading.Load(artifact(described))
		test.Expect(t, failure, "ok")
	}

	for _, role := range []string{"A", "B", "D", "C"} {
		_, failure := loading.Require(contract(role), system(booted, platform))
		test.Expect(t, failure, "ok")
	}

	if len(loading.Instances) != 3 {
		t.Fatal(loading.Instances)
	}
}

func Test_c06_changing_any_one_field_of_a_contract_reference_is_refused_never_substituted(t *testing.T) {
	loading := fresh()
	image := component.Image([]string{}, []string{iface("A")}, 0)
	exact := manifest(single, image)
	test.Expect(t, inspected(loading, loader.Pack(image, []byte(exact), [][]byte{bundle("A")})), "ok")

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
		test.Expect(t, inspected(loading, loader.Pack(image, []byte(changed), [][]byte{bundle("A")})), "INVALID")
	}
}

func Test_l10_a_dead_provider_is_withdrawn_its_mandatory_consumers_wait_and_optional_ones_progress(
	t *testing.T,
) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(single))
	loading.Load(
		artifact(spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, threads: 1}),
	)

	loading.Load(artifact(spec{
		name:    "c",
		imports: []imported{{service: "A", optional: true}},
		exports: []string{"C"},
		needs:   []values.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	}))

	b, _ := loading.Require(contract("B"), system(booted, platform))
	c, _ := loading.Require(contract("C"), system(booted, platform))
	a, _ := loading.Require(contract("A"), system(booted, platform))
	provider, _ := loading.Locate(a)
	waiting, _ := loading.Locate(b)
	independent, _ := loading.Locate(c)

	test.Expect(t, live(booted).End(provider, values.Faulted, platform), "ok")
	test.Expect(t, loading.Sweep(system(booted, &fake{})), "ok")

	if !live(booted).Processes[waiting].Suspended || live(booted).Processes[independent].Suspended {
		t.Fatal("suspension")
	}

	for _, link := range live(booted).Links {
		if link.Provider == provider {
			t.Fatal(link)
		}
	}

	test.Expect(
		t,
		live(
			booted,
		).Route(independent, loading.Instances[c].Thread, iface("A"), "Call", []byte("{}"), platform),
		"ok",
	)

	if !slices.Equal(platform.answers, []string{missing}) {
		t.Fatal(platform.answers)
	}

	_, failure := loading.Locate(a)
	test.Expect(t, failure, "MISSING")

	ended, _ := live(booted).Wait(kernel.Loader, provider)

	if ended == nil || ended.End != values.Faulted || ended.Code != nil {
		t.Fatal(ended)
	}

	successor, _ := loading.Require(contract("A"), system(booted, platform))

	process, _ := loading.Locate(successor)

	if successor == a || live(booted).Processes[process].End != nil {
		t.Fatal(successor, a)
	}
}
