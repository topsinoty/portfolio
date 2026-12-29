package loader_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/boot/test/standin"
)

const missing = `{"err":{"rejected":{"reason":"MISSING"}}}`

func Test_l03_an_absent_optional_provider_is_observable_and_does_not_block_activation(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "A"}, {service: "C", optional: true}},
		exports: []string{"B"},
		needs:   []loader.Need{{Target: "demo#C", Action: "Call"}},
		threads: 1,
	})

	_, process := loading.require(t, "B")
	loading.run(t)
	test.Expect(t, loading.kernel.Ask(process, loader.Request{Service: "demo#C", Operation: "Call"}), "ok")

	if !slices.Equal(loading.kernel.Answers, []string{missing}) {
		t.Fatal(loading.kernel.Answers)
	}
}

func Test_l05_repeated_activation_returns_the_one_published_instance(t *testing.T) {
	loading := assembled(t)
	module := loading.stage(t, specA)
	first, err := loading.ask(t, "", "Activate", fields{"module": module})
	test.Expect(t, err, "ok")

	after := loading.kernel.Inventory()
	again, err := loading.ask(t, "", "Activate", fields{"module": module})
	test.Expect(t, err, "ok")

	required, _ := loading.require(t, "A")

	if again != first || required != first.Instance || loading.kernel.Inventory() != after || after.Alive != 1 {
		t.Fatal(first, again, required, loading.kernel.Inventory())
	}
}

func Test_l06_a_failed_activation_leaves_no_trace_and_earlier_services_stand(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	provider, process := loading.require(t, "A")
	loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []loader.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	})

	before := loading.kernel.Inventory()
	loading.kernel.Full = true
	_, err := loading.Require(contract("B"))
	test.Expect(t, err, "EXHAUSTED")

	if after := loading.kernel.Inventory(); after != before || loading.kernel.Ended(process) {
		t.Fatal(before, after)
	}

	if serving, _ := loading.require(t, "A"); serving != provider {
		t.Fatal(serving)
	}
}

func Test_m05_staging_implies_no_process_or_authority_and_a_missing_provider_is_reported(t *testing.T) {
	loading := assembled(t)
	module := loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []loader.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	})

	_, err := loading.Require(contract("B"))
	test.Expect(t, err, "MISSING")

	if len(loading.kernel.Spawned) > 0 || loading.kernel.Inventory() != (standin.Inventory{}) {
		t.Fatal(loading.kernel.Spawned)
	}

	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "ok")
}

func Test_m03_m04_a_service_a_command_and_a_driver_are_admitted_from_bytes_alone_by_one_path(t *testing.T) {
	policy := approving()
	policy.Facilities = []loader.Facility{{Service: "demo#F", Role: "demo#C"}}
	loading := assembledWith(t, policy)

	loading.stage(t, spec{name: "service", exports: []string{"A", "B"}, threads: 1})
	loading.stage(t, spec{name: "command", exports: []string{"D"}, threads: 1})
	loading.stage(t, spec{name: "driver", imports: []imported{{service: "F"}}, exports: []string{"C"}, threads: 1})

	for _, role := range []string{"A", "B", "D", "C"} {
		loading.require(t, role)
	}

	if len(loading.kernel.Spawned) != 3 {
		t.Fatal(loading.kernel.Spawned)
	}
}

func Test_c06_changing_any_one_field_of_a_contract_reference_is_refused_never_substituted(t *testing.T) {
	loading := newStaging()
	image := component.Image([]string{}, []string{iface("A")}, 0)
	exact := manifest(specA, image)
	test.Expect(t, admitted(loading, component.Pack(image, []byte(exact), [][]byte{bundle("A")})), "ok")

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
		test.Expect(t, admitted(loading, component.Pack(image, []byte(changed), [][]byte{bundle("A")})), "INVALID")
	}
}

func Test_l10_a_dead_provider_is_withdrawn_its_mandatory_consumers_wait_and_optional_ones_progress(
	t *testing.T,
) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.stage(t, spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, threads: 1})

	loading.stage(t, spec{
		name:    "c",
		imports: []imported{{service: "A", optional: true}},
		exports: []string{"C"},
		needs:   []loader.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	})

	_, waiting := loading.require(t, "B")
	_, independent := loading.require(t, "C")
	instance, provider := loading.require(t, "A")
	loading.run(t)
	test.Expect(t, loading.kernel.Crash(provider), "ok")
	loading.applyChanges(t, 1)

	if !loading.kernel.Suspended(waiting) || loading.kernel.Suspended(independent) {
		t.Fatal("suspension")
	}

	test.Expect(t, loading.kernel.Ask(independent, loader.Request{Service: "demo#A", Operation: "Call"}), "ok")

	if !slices.Equal(loading.kernel.Answers, []string{missing}) {
		t.Fatal(loading.kernel.Answers)
	}

	_, err := loading.Locate(instance)
	test.Expect(t, err, "MISSING")

	if reports := loading.TakeReports(); len(reports) != 1 || !reports[0].Faulted {
		t.Fatal(reports)
	}

	successor, process := loading.require(t, "A")

	if successor == instance || loading.kernel.Ended(process) {
		t.Fatal(successor, instance)
	}
}

func Test_l04_l06_a_failed_activation_ends_the_dependencies_it_started_itself(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "A"}, {service: "C"}},
		exports: []string{"B"},
		threads: 1,
	})

	before := loading.kernel.Inventory()
	_, err := loading.Require(contract("B"))
	test.Expect(t, err, "MISSING")

	if after := loading.kernel.Inventory(); after != before || len(loading.kernel.Spawned) != 1 {
		t.Fatal(before, after)
	}
}
