package main

import (
	"testing"

	"topsinoty.com/modules/bootloader/kernel"
	"topsinoty.com/modules/bootloader/loader"
)

func Test_s01_the_loader_returns_the_exact_bytes_of_each_release_it_lists_and_no_other(t *testing.T) {
	boot := configured(t)
	ask := func(operation string, contract *contractFields) (output, kernel.Failure) {
		value, failure := boot.handleLoader(kernel.Delivery{Operation: operation}, arguments{Contract: contract}, &kernel.Epoch{}, &fake{})
		found, _ := value.(output)
		return found, failure
	}
	listed, failure := ask("ListReleases", nil)
	expect(t, failure, "ok")
	contracts, _ := listed["contracts"].([]wireContract)
	if len(contracts) != len(desktopSettings(t).bundles) {
		t.Fatal(contracts)
	}
	for _, found := range contracts {
		answered, failure := ask("GetRelease", &contractFields{Service: found.Service, Version: found.Version, Pin: found.Pin})
		expect(t, failure, "ok")
		if bundle, _ := answered["bundle"].([]byte); loader.Pin(bundle) != found.Pin {
			t.Fatal(found)
		}
	}
	first := contracts[0]
	refused := []struct {
		given *contractFields
		want  string
	}{
		{&contractFields{Service: "os.none#None", Version: first.Version, Pin: first.Pin}, "MISSING"},
		{&contractFields{Service: first.Service, Version: "9.9.9", Pin: first.Pin}, "MISSING"},
		{&contractFields{Service: first.Service, Version: first.Version, Pin: "sha256:00"}, "MISSING"},
		{&contractFields{Service: first.Service, Version: first.Version}, "INVALID"},
		{nil, "INVALID"},
	}
	for _, asked := range refused {
		_, failure := ask("GetRelease", asked.given)
		expect(t, failure, asked.want)
	}
}
