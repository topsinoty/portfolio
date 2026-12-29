package loader_test

import (
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func Test_l07_deactivate_refuses_a_required_provider_but_not_an_optional_one(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "A", optional: true}},
		exports: []string{"B"},
		threads: 1,
	})

	loading.require(t, "B")
	provider, process := loading.require(t, "A")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "ok")

	_, err := loading.Locate(provider)
	test.Expect(t, err, "MISSING")
	loading.run(t)

	if !loading.kernel.Ended(process) {
		t.Fatal("withdrawn provider kept")
	}
}

func Test_l07_d05_deactivate_lets_an_admitted_call_finish_and_a_drained_provider_is_not_reported(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.holding = true
	provider, process := loading.require(t, "A")
	_, err := loading.kernel.Invoke(process, values.Request{Service: "demo#A", Operation: "Call"})
	test.Expect(t, err, "ok")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "ok")
	loading.run(t)

	if loading.kernel.Ended(process) {
		t.Fatal("stopped before its call finished")
	}

	loading.kernel.Released = []string{"hold"}
	loading.run(t)

	if !loading.kernel.Ended(process) {
		t.Fatal("drained provider kept")
	}

	loading.applyChanges(t, 1)

	if reports := loading.TakeReports(); len(reports) > 0 {
		t.Fatal(reports)
	}
}
