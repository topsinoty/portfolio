package boot_test

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/topsinoty/topsi-lib/go/values"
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
	getting := func(contract map[string]string) string {
		payload, _ := json.Marshal(map[string]any{"contract": contract})

		return asking(loaderRole, "GetRelease", string(payload))
	}

	var held []values.Contract

	asks := []string{asking(loaderRole, "ListReleases", "{}")}

	for _, found := range trusted(t) {
		contract := found.Contract
		held = append(held, contract)
		asks = append(
			asks,
			getting(map[string]string{
				"service": contract.Service,
				"version": contract.Version,
				"pin":     contract.Pin,
			}),
		)
	}

	first := held[0]

	refused := []struct {
		ask  string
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
		{getting(map[string]string{"service": first.Service, "version": first.Version}), "MISSING"},
		{asking(loaderRole, "GetRelease", "{}"), "MISSING"},
	}

	for _, asked := range refused {
		asks = append(asks, asked.ask)
	}

	controller, system := powered(asks...)
	seed := artifact(t, []imported{{loaderRole, []string{"ListReleases", "GetRelease"}}}, 0)
	started(t, controller, settingsWith(t, policy), seeded(t, seed))

	if len(system.Answers) != 1+len(held)+len(refused) {
		t.Fatal(len(system.Answers))
	}

	var answers []releaseAnswer

	for _, text := range system.Answers {
		var decoded releaseAnswer

		if err := json.Unmarshal([]byte(text), &decoded); err != nil {
			t.Fatal(err)
		}

		answers = append(answers, decoded)
	}

	listed := answers[0].Ok.Contracts

	if len(listed) != len(held) {
		t.Fatal(listed)
	}

	for index, contract := range held {
		if !slices.Contains(listed, contract) || values.Pin(answers[1+index].Ok.Bundle) != contract.Pin {
			t.Fatal(contract)
		}
	}

	for index, asked := range refused {
		if got := answers[1+len(held)+index].Err.Rejected.Reason; got != asked.want {
			t.Fatal(index, got, asked.want)
		}
	}
}
