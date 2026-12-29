package boot_test

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
)

func Test_b05_a_provider_calls_the_kernel_and_the_loader_before_it_is_ready(t *testing.T) {
	seed := artifact(
		t,
		[]imported{{"os.process#Process", []string{"Inspect"}}, {loaderRole, []string{"Load"}}},
		0,
	)

	controller, system := powered(
		asking(processRole, "Inspect", `{"target":"$thread"}`),
		asking(loaderRole, "Load", carrying(packed(t, "other", filesRole, []imported{}, 4<<20))),
	)

	started(t, controller, settingsWith(t, trapPolicy), seeded(t, seed))

	if len(system.Answers) < 2 || system.Answers[0] != `{"ok":{"state":"WAITING"}}` {
		t.Fatal(system.Answers)
	}

	if !strings.HasPrefix(system.Answers[1], `{"ok":{"module":"sha256:`) {
		t.Fatal(system.Answers[1][:min(80, len(system.Answers[1]))])
	}

	if len(system.Spawned) != 1 {
		t.Fatal(system.Spawned)
	}
}

func Test_b04_two_candidates_without_a_choice_conflict_and_a_choice_starts_only_that_one(t *testing.T) {
	controller, system := powered()
	requested := seeded(t, artifact(t, []imported{}, 0), artifact(t, []imported{}, 64))
	_, err := controller.Start(settingsWith(t, trapPolicy), requested)
	test.Expect(t, err, "CONFLICT")

	if len(system.Spawned) != 0 {
		t.Fatal(system.Spawned)
	}

	chosen, err := admitting(t).Load(requested.Seeds[1])
	test.Expect(t, err, "ok")

	requested.Choices = []core.Choice{{Role: requested.Roles[0], Module: chosen.Module}}
	started(t, controller, settingsWith(t, trapPolicy), requested)

	if !slices.Equal(system.Spawned, []string{chosen.Module}) ||
		values.Pin(system.Staged[chosen.Module].Image.Contents) != chosen.Manifest.ImagePin {
		t.Fatal(system.Spawned)
	}
}

func Test_f04_d02_a_role_is_filled_by_contract_whatever_its_package_is_called(t *testing.T) {
	controller, system := powered()
	seed := packed(t, "a-differently-named-file-server", filesRole, []imported{}, 0)
	found, err := admitting(t).Load(seed)
	test.Expect(t, err, "ok")

	if found.Manifest.Name != "a-differently-named-file-server" {
		t.Fatal(found.Manifest.Name)
	}

	started(t, controller, settingsWith(t, trapPolicy), seeded(t, seed))

	if len(system.Spawned) != 1 {
		t.Fatal(system.Spawned)
	}
}

type answer struct {
	Ok struct {
		Module string `json:"module"`

		Manifest struct {
			Name     string `json:"name"`
			ImagePin string `json:"imagePin"`
			Imports  []struct {
				Alias    string `json:"alias"`
				Optional *bool  `json:"optional"`
			} `json:"imports"`

			Exports []values.Contract `json:"exports"`
			Needs   []loader.Need     `json:"needs"`

			Limits struct {
				OutstandingCalls int `json:"outstandingCalls"`
				MemoryBytes      int `json:"memoryBytes"`
			} `json:"limits"`
		} `json:"manifest"`
	} `json:"ok"`

	Err struct {
		Rejected struct {
			Reason string `json:"reason"`
		} `json:"rejected"`
	} `json:"err"`
}

func inspected(t *testing.T, policyText string) []answer {
	t.Helper()

	seed := artifact(t, []imported{{loaderRole, []string{"Load", "Inspect"}}}, 0)
	damaged := slices.Clone(seed)
	damaged[len(seed)/4] ^= 1
	controller, system := powered(
		asking(loaderRole, "Inspect", carrying(seed)),
		asking(loaderRole, "Inspect", carrying(damaged)),
	)

	started(t, controller, settingsWith(t, policyText), seeded(t, seed))

	var answers []answer

	for _, text := range system.Answers {
		var decoded answer

		if err := json.Unmarshal([]byte(text), &decoded); err != nil {
			t.Fatal(err)
		}

		answers = append(answers, decoded)
	}

	return answers
}

func Test_s02_a_process_inspects_through_the_loader_only_with_an_approved_need_and_damage_is_invalid(
	t *testing.T,
) {
	denied := inspected(t, trapPolicy)

	if len(denied) != 2 || denied[0].Err.Rejected.Reason != "DENIED" ||
		denied[1].Err.Rejected.Reason != "DENIED" {
		t.Fatal(denied)
	}

	approved := strings.Replace(
		trapPolicy,
		`"action": "Load"}`,
		`"action": "Load"}, {"role": "os.files#Files", "target": "os.loader#Loader", "action": "Inspect"}`,
		1,
	)

	answers := inspected(t, approved)

	if len(answers) != 2 || answers[1].Err.Rejected.Reason != "INVALID" {
		t.Fatal(answers)
	}

	found := answers[0].Ok
	manifest := found.Manifest

	checks := []bool{
		strings.HasPrefix(found.Module, "sha256:"),
		found.Manifest.Name == "files",
		strings.HasPrefix(manifest.ImagePin, "sha256:"),
		len(manifest.Imports) == 1 && manifest.Imports[0].Alias == "os:loader/loader@0.6.0",
		len(manifest.Imports) == 1 && manifest.Imports[0].Optional != nil && !*manifest.Imports[0].Optional,
		len(manifest.Exports) == 1 && manifest.Exports[0].Service == "os.files#Files",
		len(manifest.Needs) == 2 && manifest.Needs[1].Action == "Inspect",
		manifest.Limits.OutstandingCalls == 2,
		manifest.Limits.MemoryBytes == 100,
	}

	if index := slices.Index(checks, false); index >= 0 {
		t.Fatal(index, found)
	}
}
