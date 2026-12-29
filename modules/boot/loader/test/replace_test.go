package loader_test

import (
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"topsinoty.com/modules/boot/loader"
)

var (
	successorSpec = spec{name: "a2", exports: []string{"A"}, threads: 3}
	consumerSpec  = spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []loader.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	}
)

func bound(t *testing.T) (loading *assembly, provider, old, consumer string) {
	t.Helper()

	loading = assembled(t)
	loading.stage(t, specA)
	loading.stage(t, consumerSpec)
	_, consumer = loading.require(t, "B")
	provider, old = loading.require(t, "A")
	loading.run(t)

	return loading, provider, old, consumer
}

func Test_l08_replace_is_busy_under_an_exclusive_lease_and_a_failed_candidate_keeps_the_previous_provider(
	t *testing.T,
) {
	loading, provider, old, consumer := bound(t)
	loading.kernel.Exclusive[old] = true
	alive := loading.kernel.Inventory().Alive
	call := loading.replace(t, provider, successorSpec)
	test.Expect(t, loading.tell(t, "", "Replace", fields{"instance": provider, "artifact": artifact(successorSpec)}), "BUSY")
	loading.run(t)
	loading.applyChanges(t, 1)
	loading.replacement(t, call, "BUSY")

	if loading.kernel.Provider(consumer, "demo#A") != old || loading.kernel.Inventory().Alive != alive {
		t.Fatal(loading.kernel.Inventory())
	}

	delete(loading.kernel.Exclusive, old)

	other := spec{name: "a3", exports: []string{"A", "B"}, threads: 1}
	test.Expect(t, loading.tell(t, "", "Replace", fields{"instance": provider, "artifact": artifact(other)}), "INVALID")
	call = loading.replace(t, provider, successorSpec)
	loading.applyChanges(t, transition-1)

	if _, answered, _ := loading.kernel.Take(call); answered {
		t.Fatal("answered early")
	}

	loading.applyChanges(t, transition)
	loading.replacement(t, call, "TIMEOUT")

	if _, located := loading.require(t, "A"); located != old || loading.kernel.Provider(consumer, "demo#A") != old {
		t.Fatal(located)
	}

	call = loading.replace(t, provider, successorSpec)

	if loading.kernel.Provider(consumer, "demo#A") != old {
		t.Fatal("moved early")
	}

	loading.run(t)
	loading.applyChanges(t, 1)
	successor := loading.replacement(t, call, "ok")
	replaced, err := loading.Locate(successor)
	test.Expect(t, err, "ok")

	if replaced == old || loading.kernel.Provider(consumer, "demo#A") != replaced {
		t.Fatal(replaced, old)
	}

	_, err = loading.Locate(provider)
	test.Expect(t, err, "MISSING")
	loading.run(t)

	if serving, _ := loading.require(t, "A"); serving != successor || !loading.kernel.Ended(old) {
		t.Fatal(serving)
	}

	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": successor}), "BUSY")
}

func Test_l08_a_successor_that_ends_before_it_is_ready_fails_the_replacement(t *testing.T) {
	loading, provider, old, consumer := bound(t)
	call := loading.replace(t, provider, successorSpec)
	successor := loading.kernel.Alive(loading.stage(t, successorSpec))[0]
	test.Expect(t, loading.kernel.Crash(successor), "ok")
	loading.applyChanges(t, 1)
	loading.replacement(t, call, "FAILED")

	if _, located := loading.require(t, "A"); located != old || loading.kernel.Provider(consumer, "demo#A") != old {
		t.Fatal(located)
	}
}

func Test_l09_a_delivered_call_drains_on_the_retired_provider_while_new_calls_route_to_the_successor(
	t *testing.T,
) {
	loading, provider, old, consumer := bound(t)
	loading.holding = true
	held, err := loading.kernel.Invoke(old, loader.Request{Service: "demo#A", Operation: "Call"})
	test.Expect(t, err, "ok")
	loading.run(t)

	loading.holding = false
	call := loading.replace(t, provider, successorSpec)
	loading.run(t)
	loading.applyChanges(t, 1)
	moved, _ := loading.Locate(loading.replacement(t, call, "ok"))
	loading.run(t)

	if loading.kernel.Ended(old) || loading.kernel.Provider(consumer, "demo#A") != moved {
		t.Fatal(moved, old)
	}

	test.Expect(t, loading.kernel.Ask(consumer, loader.Request{Service: "demo#A", Operation: "Call"}), "ok")

	if entered := loading.kernel.Entered; entered[len(entered)-1].Process != moved {
		t.Fatal(entered)
	}

	loading.kernel.Released = []string{"hold"}
	loading.run(t)

	if _, drained, _ := loading.kernel.Take(held); !drained || !loading.kernel.Ended(old) {
		t.Fatal("retired provider kept")
	}

	loading.applyChanges(t, 2)

	if reports := loading.TakeReports(); len(reports) > 0 || loading.applyChanges(t, 2) {
		t.Fatal(reports)
	}
}

func Test_b06_b07_draining_stops_consumers_before_providers_after_any_number_of_replacements(t *testing.T) {
	for replacements := range 12 {
		loading, provider, _, consumer := bound(t)

		for range replacements {
			call := loading.replace(t, provider, successorSpec)
			loading.run(t)
			loading.applyChanges(t, 1)

			provider = loading.replacement(t, call, "ok")

			loading.run(t)
		}

		last, err := loading.Locate(provider)
		test.Expect(t, err, "ok")

		before := len(loading.kernel.Stopped)
		test.Expect(t, loading.StopAll(), "ok")
		stopped := loading.kernel.Stopped[before:]

		if loading.kernel.Inventory().Alive > 0 || len(stopped) != 2 || stopped[0] != consumer || stopped[1] != last {
			t.Error(replacements, stopped)
		}
	}
}

func Test_l08_l11_a_replacement_leaves_one_module_staged_and_holds_nothing_unapproved(t *testing.T) {
	loading, provider, _, _ := bound(t)
	needing := successorSpec
	needing.name = specA.name
	needing.needs = []loader.Need{{Target: "demo#B", Action: "Call"}}
	call := loading.replace(t, provider, needing)
	loading.applyChanges(t, transition)
	loading.replacement(t, call, "TIMEOUT")
	call = loading.replace(t, provider, needing)
	loading.run(t)
	loading.applyChanges(t, 1)
	_, process := loading.require(t, "A")

	if rights := loading.kernel.Rights(process); len(rights) != 0 {
		t.Fatal(rights)
	}

	successor := loading.replacement(t, call, "ok")
	again := specA
	again.name = "a3"
	call = loading.replace(t, successor, again)
	loading.run(t)
	loading.applyChanges(t, 1)
	loading.replacement(t, call, "ok")
	loading.run(t)
	loading.applyChanges(t, 1)
	test.Expect(t, loading.tell(t, "", "Load", fields{"artifact": artifact(needing)}), "ok")
}
