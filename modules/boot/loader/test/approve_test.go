package loader_test

import (
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"topsinoty.com/modules/boot/loader"
)

func Test_l11_a_module_loaded_after_boot_holds_nothing_until_it_is_approved_and_then_its_own_needs(t *testing.T) {
	policy := approving()
	policy.Approve = []loader.Rule{{Role: applicationService, Target: "demo#A", Action: "Call"}}
	loading := assembledWith(t, policy)
	desk := loading.stage(t, spec{name: "desk", exports: []string{"D"}, threads: 1})
	_, caller := loading.require(t, "D")
	needs := []loader.Need{{Target: "demo#A", Action: "Call"}, {Target: "demo#B", Action: "Run"}}
	app := artifact(spec{name: "app", exports: []string{"Application"}, needs: needs, threads: 1})
	loaded, err := loading.ask(t, caller, "Load", fields{"artifact": app})
	test.Expect(t, err, "ok")

	if rights := loading.kernel.Rights(loading.open(t, caller)); len(rights) != 0 {
		t.Fatal(rights)
	}

	test.Expect(t, loading.tell(t, caller, "Approve", fields{"module": "sha256:other"}), "MISSING")
	test.Expect(t, loading.tell(t, caller, "Approve", fields{"module": loaded.Module}), "ok")
	test.Expect(t, loading.tell(t, caller, "Approve", fields{"module": desk}), "ok")

	if rights := loading.kernel.Rights(loading.open(t, caller)); len(rights) != len(needs) ||
		rights[1].Target != needs[1].Target || rights[1].Action != needs[1].Action {
		t.Fatal(rights)
	}
}

func Test_l11_a_module_loaded_after_boot_takes_neither_a_name_nor_a_role_from_a_seed(t *testing.T) {
	loading := assembled(t)
	seed := loading.stage(t, specA)
	taking := artifact(spec{name: "a", exports: []string{"B"}, threads: 1})
	test.Expect(t, loading.tell(t, "", "Load", fields{"artifact": taking}), "CONFLICT")

	posing := artifact(spec{name: "posing", exports: []string{"A"}, threads: 1})
	loaded, err := loading.ask(t, "", "Load", fields{"artifact": posing})
	test.Expect(t, err, "ok")
	test.Expect(t, loading.tell(t, "", "Approve", fields{"module": loaded.Module}), "ok")
	loading.require(t, "A")

	if len(loading.kernel.Alive(seed)) != 1 || len(loading.kernel.Alive(loaded.Module)) != 0 {
		t.Fatal(loading.kernel.Spawned)
	}
}
