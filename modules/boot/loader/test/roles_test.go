package loader_test

import (
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

func Test_s12_only_the_module_bound_to_the_role_may_link_a_facility(t *testing.T) {
	policy := approving()
	policy.Facilities = []loader.Facility{{Service: "demo#F", Role: "demo#A"}}
	loading := assembledWith(t, policy)
	driving := func(name string, exports ...string) spec {
		return spec{name: name, imports: []imported{{service: "F"}}, exports: exports, threads: 1}
	}

	driver := loading.stage(t, driving("driver", "A"))
	loading.stage(t, driving("app", "B"))
	loading.stage(t, driving("posing", "A", "C"))
	test.Expect(t, loading.staging.Choose(contract("A"), driver), "ok")

	for _, role := range []string{"B", "C"} {
		_, err := loading.Require(contract(role))
		test.Expect(t, err, "DENIED")
	}

	_, process := loading.require(t, "A")

	if linked := loading.kernel.Provider(process, "demo#F"); linked != loader.PlatformProvider {
		t.Fatal(linked)
	}
}

func Test_i01_a_need_is_granted_at_start_only_to_the_module_bound_to_the_role_it_is_approved_for(
	t *testing.T,
) {
	policy := approving()
	policy.Approved = libauthpol.Policy{{Role: "demo#A", Target: "demo#Kernel", Action: "Grant"}: true}
	loading := assembledWith(t, policy)
	granting := func(name string, export string) spec {
		return spec{
			name:    name,
			exports: []string{export},
			needs:   []values.Need{{Target: "demo#Kernel", Action: "Grant"}},
			threads: 1,
		}
	}

	loading.stage(t, granting("granter", "A"))
	loading.stage(t, granting("app", "B"))

	for role, want := range map[string]int{"A": 1, "B": 0} {
		_, process := loading.require(t, role)

		if rights := loading.kernel.Rights(process); len(rights) != want {
			t.Fatal(role, rights)
		}
	}
}
