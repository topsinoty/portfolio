package boot_test

import (
	"encoding/json"
	"slices"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type releaseAnswer struct {
	Ok struct {
		Contracts []values.Contract `json:"contracts"`
		Bundle    []byte            `json:"bundle"`
	} `json:"ok"`

	Err struct {
		Rejected struct {
			Reason string `json:"reason"`
		} `json:"rejected"`
	} `json:"err"`
}

func Test_s01_the_loader_returns_the_exact_bytes_of_each_release_it_lists_and_no_other(t *testing.T) {
	policy := `{"id": "desktop", "approve": [{"role": "os.files#Files", "target": "os.loader#Loader", "action": "ListReleases"}, {"role": "os.files#Files", "target": "os.loader#Loader", "action": "GetRelease"}], "facilities": []}`
	reading := release(t, loaderRole)
	asking := func(operation, payload string) scriptedTrap {
		return scriptedTrap{alias: reading.Interface, operation: operation, payload: payload}
	}

	getting := func(contract map[string]string) scriptedTrap {
		payload, _ := json.Marshal(map[string]any{"contract": contract})

		return asking("GetRelease", string(payload))
	}

	var held []values.Contract

	traps := []scriptedTrap{asking("ListReleases", "{}")}

	for _, found := range trusted(t) {
		contract := found.Contract
		held = append(held, contract)
		traps = append(
			traps,
			getting(map[string]string{
				"service": contract.Service,
				"version": contract.Version,
				"pin":     contract.Pin,
			}),
		)
	}

	first := held[0]

	refused := []struct {
		trap scriptedTrap
		want string
	}{
		{
			getting(map[string]string{"service": "os.none#None", "version": first.Version, "pin": first.Pin}),
			"MISSING",
		},
		{
			getting(map[string]string{"service": first.Service, "version": "9.9.9", "pin": first.Pin}),
			"MISSING",
		},
		{
			getting(
				map[string]string{"service": first.Service, "version": first.Version, "pin": "sha256:00"},
			),
			"MISSING",
		},
		{getting(map[string]string{"service": first.Service, "version": first.Version}), "INVALID"},
		{asking("GetRelease", "{}"), "INVALID"},
	}

	for _, asked := range refused {
		traps = append(traps, asked.trap)
	}

	platform := &fake{traps: traps}
	seed := artifact(t, []imported{{loaderRole, []string{"ListReleases", "GetRelease"}}}, 0)
	started(t, &boot.Controller{}, trapSettings(t, policy), seeded(t, seed), platform)

	if len(platform.answers) != 1+len(held)+len(refused) {
		t.Fatal(len(platform.answers))
	}

	var answers []releaseAnswer

	for _, text := range platform.answers {
		var decoded releaseAnswer

		if failure := json.Unmarshal([]byte(text), &decoded); failure != nil {
			t.Fatal(failure)
		}

		answers = append(answers, decoded)
	}

	listed := answers[0].Ok.Contracts

	if len(listed) != len(held) {
		t.Fatal(listed)
	}

	for index, contract := range held {
		if !slices.Contains(listed, contract) || loader.Pin(answers[1+index].Ok.Bundle) != contract.Pin {
			t.Fatal(contract)
		}
	}

	for index, asked := range refused {
		if got := answers[1+len(held)+index].Err.Rejected.Reason; got != asked.want {
			t.Fatal(index, got, asked.want)
		}
	}
}
