package loader_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/boot/test/standin"
)

func admitted(staging *loader.Staging, bytes []byte) error {
	_, err := staging.Load(bytes)

	return err
}

func Test_l01_inspect_keeps_nothing_and_load_stages_once(t *testing.T) {
	loading := assembled(t)
	inspected, err := loading.ask(t, "", "Inspect", fields{"artifact": artifact(specA)})
	test.Expect(t, err, "ok")
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": inspected.Module}), "MISSING")

	first := loading.stage(t, specA)
	second := loading.stage(t, specA)

	if first != second || first != inspected.Module || loading.kernel.Inventory() != (standin.Inventory{}) {
		t.Fatal(first, second, loading.kernel.Inventory())
	}

	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": first}), "ok")
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": first}), "MISSING")
}

func Test_m01_duplicate_aliases_and_zero_limits_are_invalid(t *testing.T) {
	loading := newStaging()
	duplicate := spec{name: "x", imports: []imported{{service: "A"}, {service: "A"}}, threads: 1}
	test.Expect(t, admitted(loading, artifact(duplicate)), "INVALID")

	zero := specA
	zero.threads = 0
	test.Expect(t, admitted(loading, artifact(zero)), "INVALID")
}

func Test_m01_a_manifest_missing_or_blanking_any_stated_field_is_invalid(t *testing.T) {
	loading := newStaging()
	image := component.Image([]string{iface("B")}, []string{iface("A")}, 0)
	stated := spec{
		name:    "whole",
		imports: []imported{{service: "B"}},
		exports: []string{"A"},
		needs:   []loader.Need{{Target: "/home", Action: "Read"}},
		threads: 1,
	}

	text := manifest(stated, image)
	bundles := [][]byte{bundle("B"), bundle("A")}
	test.Expect(t, admitted(loading, component.Pack(image, []byte(text), bundles)), "ok")

	refused := func(changed string) {
		t.Helper()

		if admitted(loading, component.Pack(image, []byte(changed), bundles)) != values.Invalid {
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
	loading := newStaging()
	image := component.Image([]string{}, []string{iface("A")}, 0)
	text := manifest(specA, image)
	test.Expect(t, admitted(loading, component.Pack(image, []byte(text), [][]byte{})), "INVALID")
	forged := strings.ReplaceAll(text, contract("A").Pin, values.Pin([]byte("forged")))
	test.Expect(t, admitted(loading, component.Pack(image, []byte(forged), [][]byte{[]byte("forged")})), "INVALID")
	test.Expect(t, admitted(loading, component.Pack(image, []byte(text), [][]byte{bundle("A")})), "ok")
}

func Test_c03_an_extra_export_or_another_profile_is_refused(t *testing.T) {
	loading := newStaging()
	image := component.Image([]string{}, []string{iface("A"), iface("B")}, 0)
	test.Expect(
		t,
		admitted(loading, component.Pack(image, []byte(manifest(specA, image)), [][]byte{bundle("A")})),
		"INVALID",
	)

	other := strings.ReplaceAll(manifest(specA, image), "browser-component", "native")
	test.Expect(t, admitted(loading, component.Pack(image, []byte(other), [][]byte{bundle("A")})), "UNSUPPORTED")
}

func Test_l02_two_candidates_conflict_until_a_choice_selects_one(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	renamed := specA
	renamed.name = "a2"
	second := loading.stage(t, renamed)
	_, err := loading.Require(contract("A"))
	test.Expect(t, err, "CONFLICT")

	test.Expect(t, loading.staging.Choose(contract("A"), second), "ok")
	loading.require(t, "A")

	if !slices.Equal(loading.kernel.Spawned, []string{second}) {
		t.Fatal(loading.kernel.Spawned)
	}
}

func Test_l04_a_cycle_conflicts_and_a_shared_provider_starts_once(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, spec{name: "b", imports: []imported{{service: "C"}}, exports: []string{"B"}, threads: 1})
	loading.stage(t, spec{name: "c", imports: []imported{{service: "B"}}, exports: []string{"C"}, threads: 1})
	_, err := loading.Require(contract("B"))
	test.Expect(t, err, "CONFLICT")

	if len(loading.kernel.Spawned) > 0 {
		t.Fatal(loading.kernel.Spawned)
	}

	loading = assembled(t)
	shared := loading.stage(t, specA)
	loading.stage(t, spec{name: "b", imports: []imported{{service: "A"}}, exports: []string{"B"}, threads: 1})
	loading.stage(t, spec{name: "c", imports: []imported{{service: "A"}}, exports: []string{"C"}, threads: 1})
	loading.stage(t, spec{
		name:    "d",
		imports: []imported{{service: "B"}, {service: "C"}},
		exports: []string{"D"},
		threads: 1,
	})
	loading.require(t, "D")

	if len(loading.kernel.Spawned) != 4 || len(loading.kernel.Alive(shared)) != 1 {
		t.Fatal(loading.kernel.Spawned)
	}
}

func Test_l07_a_required_provider_is_busy_and_i01_an_unapproved_need_starts_without_a_grant(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "A"}},
		exports: []string{"B"},
		needs:   []loader.Need{{Target: "demo#A", Action: "Call"}},
		threads: 1,
	})

	consumer, _ := loading.require(t, "B")
	provider, _ := loading.require(t, "A")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "BUSY")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": consumer}), "ok")

	loading.run(t)
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "ok")
	loading.stage(t, spec{
		name:    "e",
		exports: []string{"C"},
		needs:   []loader.Need{{Target: "os.files#Files", Action: "Write"}},
		threads: 1,
	})

	_, process := loading.require(t, "C")

	if rights := loading.kernel.Rights(process); len(rights) > 0 {
		t.Fatal(rights)
	}
}

func Test_m01_an_artifact_that_claims_more_names_than_it_holds_is_invalid_at_once(t *testing.T) {
	claiming := []byte{0, 'a', 's', 'm', 0x0d, 0, 1, 0, 10, 5, 0xff, 0xff, 0xff, 0xff, 0x07}
	began := time.Now()
	test.Expect(t, admitted(newStaging(), claiming), "INVALID")

	if time.Since(began) > time.Second {
		t.Fatal("kept counting")
	}
}
