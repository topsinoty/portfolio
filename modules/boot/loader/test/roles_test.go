package loader_test

import (
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

func Test_s12_only_the_module_bound_to_the_role_may_link_a_facility(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Facilities = append(loading.Facilities, loader.Facility{Service: "demo#F", Role: "demo#A"})
	loading.Approved[libauthpol.Rule{Role: "demo#A", Target: "demo#F", Action: "Show"}] = true
	driving := func(name string, exports ...string) spec {
		return spec{
			name:    name,
			imports: []imported{{service: "F"}},
			exports: exports,
			needs:   []values.Need{{Target: "demo#F", Action: "Show"}},
			threads: 1,
		}
	}

	driver, _ := loading.Load(artifact(driving("driver", "A")))
	loading.Load(artifact(driving("app", "B")))

	posing, _ := loading.Load(artifact(driving("posing", "A", "C")))

	if driver == posing {
		t.Fatal(driver)
	}

	loading.Choices[contract("A")] = driver

	for _, role := range []string{"B", "C"} {
		_, failure := loading.Require(contract(role), system(booted, platform))
		test.Expect(t, failure, "DENIED")
	}

	required, failure := loading.Require(contract("A"), system(booted, platform))
	test.Expect(t, failure, "ok")

	process, _ := loading.Locate(required)
	linked := ""

	for route, link := range live(booted).Links {
		if route.Consumer == process {
			linked = link.Provider
		}
	}

	if linked != values.PlatformProvider {
		t.Fatal(linked)
	}
}

func Test_i01_a_need_is_granted_at_start_only_to_the_module_bound_to_the_role_it_is_approved_for(
	t *testing.T,
) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Approved = libauthpol.Policy{{Role: "demo#A", Target: "demo#Kernel", Action: "Grant"}: true}
	granting := func(name string, export string) spec {
		return spec{
			name:    name,
			exports: []string{export},
			needs:   []values.Need{{Target: "demo#Kernel", Action: "Grant"}},
			threads: 1,
		}
	}

	loading.Load(artifact(granting("granter", "A")))
	loading.Load(artifact(granting("app", "B")))

	holds := func(role string) bool {
		instance, _ := loading.Require(contract(role), system(booted, platform))

		process, _ := loading.Locate(instance)

		for _, right := range live(booted).Grants {
			if process != "" && right.Subject == process {
				return true
			}
		}

		return false
	}

	if holds("B") || !holds("A") {
		t.Fatal("grants")
	}
}
