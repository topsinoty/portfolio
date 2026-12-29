package loader_test

import (
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader/test/component"
)

var (
	provider = spec{name: "provider", exports: []string{"Own"}, threads: 1}
	consumer = spec{name: "consumer", imports: []imported{{service: "Own"}}, exports: []string{"B"}, threads: 1}
)

func Test_c04_an_artifact_introduces_a_contract_that_another_then_calls(t *testing.T) {
	loading := assembled(t)
	provided := loading.stage(t, provider)
	loading.stage(t, consumer)
	_, process := loading.require(t, "B")

	if linked := loading.kernel.Provider(process, "demo#Own"); linked == "" {
		t.Fatal("not linked")
	}

	if image := loading.kernel.Staged[provided].Image; len(image.Bundles) != 1 ||
		string(image.Bundles[0]) != string(bundle("Own")) {
		t.Fatal(image)
	}
}

func Test_c04_an_introduced_contract_never_takes_the_place_of_a_known_one(t *testing.T) {
	loading := newStaging()
	image := component.Image([]string{}, []string{iface("Own")}, 0)
	text := manifest(provider, image)
	test.Expect(t, admitted(loading, component.Pack(image, []byte(text), [][]byte{bundle("Own")})), "ok")

	changes := []struct {
		service string
		as      string
		bundle  []byte
	}{
		{"Own", "demo#Own", introducing("changed", "demo#Own", iface("Own"))},
		{"Own", "demo#A", introducing("Own", "demo#A", iface("Own"))},
		{"Own", "demo#Own2", introducing("Own", "demo#Own2", iface("A"))},
		{"Own", "os.files#Files", introducing("Own", "os.files#Files", iface("Own"))},
		{"Own", "demo#Own2", introducing("Own", "demo#Own2", "os:files/files@1")},
		{"Own", "demo#Own2", introducing("Own", "demo#Own3", iface("Own2"))},
		{"Own", "demo#Own2", []byte("{}")},
	}

	for index, change := range changes {
		changed := strings.ReplaceAll(text, contract("Own").Pin, values.Pin(change.bundle))
		changed = strings.ReplaceAll(changed, "'demo#Own'", "'"+change.as+"'")

		if err := admitted(loading, component.Pack(image, []byte(changed), [][]byte{change.bundle})); err != values.Invalid {
			t.Fatal(index, err)
		}
	}
}

func Test_c04_one_artifact_cannot_pin_a_contract_twice(t *testing.T) {
	other := introducing("other", "demo#Own", iface("Own"))
	image := component.Image([]string{iface("Own")}, []string{iface("Own")}, 0)
	both := spec{name: "both", imports: []imported{{service: "Own"}}, exports: []string{"Own"}, threads: 1}
	text := manifest(both, image)
	twice := strings.Replace(text, contract("Own").Pin, values.Pin(other), 1)
	artifact := component.Pack(image, []byte(twice), [][]byte{bundle("Own"), other})
	test.Expect(t, admitted(newStaging(), artifact), "INVALID")
}
