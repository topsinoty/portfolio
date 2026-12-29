package loader_test

import (
	"strings"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func inspected(loading *loader.Loader, bytes []byte) values.Failure {
	_, _, _, failure := loading.Inspect(bytes)

	return failure
}

func Test_l01_inspect_keeps_nothing_and_load_stages_once(t *testing.T) {
	loading := fresh()
	bytes := artifact(specA)
	test.Expect(t, inspected(loading, bytes), "ok")

	if len(loading.Staged) != 0 {
		t.Fatal(loading.Staged)
	}

	first, _ := loading.Load(bytes)

	second, _ := loading.Load(bytes)

	if first != second || len(loading.Staged) != 1 {
		t.Fatal(first, second, loading.Staged)
	}
}

func Test_m01_duplicate_aliases_and_zero_limits_are_invalid(t *testing.T) {
	loading := fresh()
	duplicate := spec{name: "x", imports: []imported{{service: "A"}, {service: "A"}}, threads: 1}
	test.Expect(t, inspected(loading, artifact(duplicate)), "INVALID")

	zero := specA
	zero.threads = 0
	test.Expect(t, inspected(loading, artifact(zero)), "INVALID")
}

func Test_m01_a_manifest_missing_or_blanking_any_stated_field_is_invalid(t *testing.T) {
	loading := fresh()
	image := component.Image([]string{iface("B")}, []string{iface("A")}, 0)
	stated := spec{
		name:    "whole",
		imports: []imported{{service: "B"}},
		exports: []string{"A"},
		needs:   []values.Need{{Target: "/home", Action: "Read"}},
		threads: 1,
	}

	text := manifest(stated, image)
	bundles := [][]byte{bundle("B"), bundle("A")}
	test.Expect(t, inspected(loading, loader.Pack(image, []byte(text), bundles)), "ok")

	refused := func(changed string) {
		t.Helper()

		if inspected(loading, loader.Pack(image, []byte(changed), bundles)).String() != "INVALID" {
			t.Error(changed)
		}
	}

	for _, line := range strings.Split(text, "\n") {
		if strings.Contains(line, " = ") {
			refused(strings.Replace(text, line+"\n", "", 1))
		}
	}

	need := "{ target = '/home', action = 'Read' }"

	for found, replacement := range map[string]string{
		"name = 'whole'":                                           "name = ''",
		"alias = '" + iface("B") + "', ":                           "",
		"optional = false, ":                                       "",
		"service = '" + contract("B").Service:                      "service = '",
		"service = '" + contract("A").Service + "', version = '1'": "service = '" + contract("A").Service + "', version = ''",
		"target = '/home', ":                                       "",
		"action = 'Read'":                                          "action = ''",
		need:                                                       need + ", " + need,
	} {
		changed := strings.Replace(text, found, replacement, 1)

		if changed == text {
			t.Fatal(found)
		}

		refused(changed)
	}
}

func Test_m02_c04_a_missing_or_self_pinned_bundle_is_invalid(t *testing.T) {
	loading := fresh()
	image := component.Image([]string{}, []string{iface("A")}, 0)
	text := manifest(specA, image)
	test.Expect(t, inspected(loading, loader.Pack(image, []byte(text), [][]byte{})), "INVALID")
	forged := strings.ReplaceAll(text, contract("A").Pin, values.Pin([]byte("forged")))
	test.Expect(t, inspected(loading, loader.Pack(image, []byte(forged), [][]byte{[]byte("forged")})), "INVALID")
	test.Expect(t, inspected(loading, loader.Pack(image, []byte(text), [][]byte{bundle("A")})), "ok")
}

func Test_c03_an_extra_export_or_another_profile_is_refused(t *testing.T) {
	loading := fresh()
	image := component.Image([]string{}, []string{iface("A"), iface("B")}, 0)
	test.Expect(
		t,
		inspected(loading, loader.Pack(image, []byte(manifest(specA, image)), [][]byte{bundle("A")})),
		"INVALID",
	)

	other := strings.ReplaceAll(manifest(specA, image), "browser-component", "native")
	test.Expect(t, inspected(loading, loader.Pack(image, []byte(other), [][]byte{bundle("A")})), "UNSUPPORTED")
}

func Test_l02_two_candidates_conflict_until_a_choice_selects_one(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(specA))
	renamed := specA
	renamed.name = "a2"
	second, _ := loading.Load(artifact(renamed))
	_, failure := loading.Require(contract("A"), system(booted, platform))
	test.Expect(t, failure, "CONFLICT")

	loading.Choices[contract("A")] = second
	instance, failure := loading.Require(contract("A"), system(booted, platform))
	test.Expect(t, failure, "ok")

	if loading.Instances[instance].Module != second {
		t.Fatal(loading.Instances[instance])
	}
}

func Test_l04_a_cycle_conflicts_and_a_shared_provider_starts_once(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(
		artifact(spec{name: "b", imports: []imported{{service: "C"}}, exports: []string{"B"}, threads: 1}),
	)

	loading.Load(
		artifact(spec{name: "c", imports: []imported{{service: "B"}}, exports: []string{"C"}, threads: 1}),
	)

	_, failure := loading.Require(contract("B"), system(booted, platform))
	test.Expect(t, failure, "CONFLICT")

	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}

	loading, booted, platform = fresh(), epoch(t), &fake{}
	calls := func(services ...string) []values.Need {
		var needs []values.Need

		for _, service := range services {
			needs = append(needs, values.Need{Target: "demo#" + service, Action: "Call"})
		}

		return needs
	}

	loading.Load(artifact(specA))
	loading.Load(artifact(spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   calls("A"),
		threads: 1,
	}))

	loading.Load(artifact(spec{
		name:    "c",
		imports: []imported{{service: "A"}},
		exports: []string{"C"},
		needs:   calls("A"),
		threads: 1,
	}))

	loading.Load(artifact(spec{
		name:    "d",
		imports: []imported{{service: "B"}, {service: "C"}},
		exports: []string{"D"},
		needs:   calls("B", "C"),
		threads: 1,
	}))

	_, failure = loading.Require(contract("D"), system(booted, platform))
	test.Expect(t, failure, "ok")

	providers := 0

	for _, instance := range loading.Instances {
		if instance.Exports[0] == contract("A") {
			providers++
		}
	}

	if platform.domains != 4 || providers != 1 {
		t.Fatal(platform.domains, providers)
	}
}

func Test_l07_a_required_provider_is_busy_and_i01_an_unapproved_need_starts_without_a_grant(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	loading.Load(artifact(specA))
	loading.Load(artifact(spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []values.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	}))

	consumer, _ := loading.Require(contract("B"), system(booted, platform))
	provider, _ := loading.Require(contract("A"), system(booted, platform))
	test.Expect(t, loading.Deactivate(provider, system(booted, platform)), "BUSY")
	test.Expect(t, loading.Deactivate(consumer, system(booted, platform)), "ok")
	test.Expect(t, loading.Deactivate(provider, system(booted, platform)), "ok")
	loading.Load(artifact(spec{
		name:    "e",
		exports: []string{"C"},
		needs:   []values.Need{{Target: "os.files#Files", Action: "Write"}},
		threads: 1,
	}))

	started, failure := loading.Require(contract("C"), system(booted, platform))
	test.Expect(t, failure, "ok")

	process, _ := loading.Locate(started)

	for _, right := range live(booted).Grants {
		if right.Subject == process {
			t.Fatal(right)
		}
	}
}
