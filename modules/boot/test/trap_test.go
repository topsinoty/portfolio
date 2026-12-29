package boot_test

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func Test_b05_a_provider_calls_the_kernel_and_the_loader_before_it_is_ready(t *testing.T) {
	controller := &boot.Controller{}
	seed := artifact(
		t,
		[]imported{{"os.process#Process", []string{"Inspect"}}, {loaderRole, []string{"Load"}}},
		0,
	)

	platform := &fake{traps: []scriptedTrap{
		{"os:process/process@0.4.2", "Inspect", `{"target":"$thread"}`},
		{"os:loader/loader@0.4.1", "Load", carrying(artifact(t, []imported{}, 4<<20))},
	}}

	started(t, controller, trapSettings(t, trapPolicy), seeded(t, seed), platform)

	if len(platform.answers) < 2 || platform.answers[0] != `{"ok":{"state":"WAITING"}}` {
		t.Fatal(platform.answers)
	}

	if !strings.HasPrefix(platform.answers[1], `{"ok":{"module":"sha256:`) {
		t.Fatal(platform.answers[1][:min(80, len(platform.answers[1]))])
	}

	if platform.domains != 1 {
		t.Fatal(platform.domains)
	}
}

func Test_b04_two_candidates_without_a_choice_conflict_and_a_choice_starts_only_that_one(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	requested := seeded(t, artifact(t, []imported{}, 0), artifact(t, []imported{}, 64))
	_, failure := controller.Start(trapSettings(t, trapPolicy), requested, platform.system())
	test.Expect(t, failure, "CONFLICT")

	if platform.domains != 0 {
		t.Fatal(platform.domains)
	}

	chosen, manifest, _, failure := admitting(t).Inspect(requested.Seeds[1])
	test.Expect(t, failure, "ok")

	requested.Choices = []boot.Choice{{Role: requested.Roles[0], Artifact: chosen}}
	started(t, controller, trapSettings(t, trapPolicy), requested, platform)

	if len(platform.images) != 1 || values.Pin(platform.images[0]) != manifest.ImagePin {
		t.Fatal(len(platform.images))
	}
}

func Test_f04_d02_a_role_is_filled_by_contract_whatever_its_package_is_called(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	seed := packed(t, "a-differently-named-file-server", filesRole, []imported{}, 0)
	_, manifest, _, failure := admitting(t).Inspect(seed)
	test.Expect(t, failure, "ok")

	if manifest.Name != "a-differently-named-file-server" {
		t.Fatal(manifest.Name)
	}

	started(t, controller, trapSettings(t, trapPolicy), seeded(t, seed), platform)

	if platform.domains != 1 {
		t.Fatal(platform.domains)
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
			Needs   []values.Need     `json:"needs"`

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

	controller := &boot.Controller{}
	seed := artifact(t, []imported{{loaderRole, []string{"Load", "Inspect"}}}, 0)
	damaged := slices.Clone(seed)
	damaged[len(seed)/4] ^= 1
	platform := &fake{traps: []scriptedTrap{
		{"os:loader/loader@0.4.1", "Inspect", carrying(seed)},
		{"os:loader/loader@0.4.1", "Inspect", carrying(damaged)},
	}}

	started(t, controller, trapSettings(t, policyText), seeded(t, seed), platform)

	var answers []answer

	for _, text := range platform.answers {
		var decoded answer

		if failure := json.Unmarshal([]byte(text), &decoded); failure != nil {
			t.Fatal(failure)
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
		manifest.Name == "files",
		strings.HasPrefix(manifest.ImagePin, "sha256:"),
		len(manifest.Imports) == 1 && manifest.Imports[0].Alias == "os:loader/loader@0.4.1",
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
