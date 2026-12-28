package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/contracts/values"
)

func Test_b05_a_provider_calls_the_kernel_and_the_loader_before_it_is_ready(t *testing.T) {
	boot := &controller{}
	seed := artifact([]imported{{"os.process#Process", "process"}, {"os.loader#Loader", "loader"}}, 0)
	platform := &fake{traps: []scriptedTrap{
		{"os:process/process@0.4.2", "Inspect", `{"target":"$thread"}`},
		{"os:loader/loader@0.4.1", "Load", carrying(artifact([]imported{}, 4<<20))},
	}}
	started(t, boot, trapSettings(t, trapPolicy), seeded(seed), platform)
	if len(platform.answers) < 2 || platform.answers[0] != `{"ok":{"state":"WAITING"}}` {
		t.Fatal(platform.answers)
	}
	if !strings.HasPrefix(platform.answers[1], `{"ok":{"module":"sha256:`) {
		t.Fatal(platform.answers[1][:min(80, len(platform.answers[1]))])
	}
	if len(boot.loader.Staged) != 2 || platform.domains != 1 {
		t.Fatal(len(boot.loader.Staged), platform.domains)
	}
}

func Test_b04_two_candidates_without_a_choice_conflict_and_a_choice_starts_only_that_one(t *testing.T) {
	boot, platform := &controller{}, &fake{}
	requested := seeded(artifact([]imported{}, 0), artifact([]imported{}, 64))
	_, failure := boot.start(trapSettings(t, trapPolicy), requested, platform.system())
	expect(t, failure, "CONFLICT")
	if len(boot.loader.Instances) != 0 {
		t.Fatal(boot.loader.Instances)
	}
	chosen, _, _, _ := boot.loader.Inspect(requested.seeds[1])
	requested.choices = []choice{{role: filesRole(), artifact: chosen}}
	started(t, boot, trapSettings(t, trapPolicy), requested, platform)
	var modules []string
	for _, instance := range boot.loader.Instances {
		modules = append(modules, instance.Module)
	}
	if !slices.Equal(modules, []string{chosen}) {
		t.Fatal(modules, chosen)
	}
}

func Test_f04_d02_a_role_is_filled_by_contract_whatever_its_package_is_called(t *testing.T) {
	boot := configured(t)
	seed := packedAs("a-differently-named-file-server", []imported{}, 0)
	_, manifest, _, failure := boot.loader.Inspect(seed)
	expect(t, failure, "ok")
	if manifest.Name != "a-differently-named-file-server" {
		t.Fatal(manifest.Name)
	}
	started(t, boot, trapSettings(t, trapPolicy), seeded(seed), &fake{})
	if len(boot.loader.Instances) != 1 {
		t.Fatal(boot.loader.Instances)
	}
}

type answer struct {
	Ok struct {
		Module   string `json:"module"`
		Manifest struct {
			Name     string `json:"name"`
			ImagePin string `json:"imagePin"`
			Imports  []struct {
				Alias    string `json:"alias"`
				Optional *bool  `json:"optional"`
			} `json:"imports"`
			Exports []values.Contract `json:"exports"`
			Needs   []values.Need     `json:"needs"`
			Limits  struct {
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
	boot := &controller{}
	seed := artifact([]imported{{"os.loader#Loader", "loader"}}, 0)
	damaged := slices.Clone(seed)
	damaged[len(seed)/4] ^= 1
	platform := &fake{traps: []scriptedTrap{
		{"os:loader/loader@0.4.1", "Inspect", carrying(seed)},
		{"os:loader/loader@0.4.1", "Inspect", carrying(damaged)},
	}}
	started(t, boot, trapSettings(t, policyText), seeded(seed), platform)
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

func Test_s02_a_process_inspects_through_the_loader_only_with_an_approved_need_and_damage_is_invalid(t *testing.T) {
	denied := inspected(t, trapPolicy)
	if len(denied) != 2 || denied[0].Err.Rejected.Reason != "DENIED" || denied[1].Err.Rejected.Reason != "DENIED" {
		t.Fatal(denied)
	}
	approved := strings.Replace(trapPolicy, `"action": "Load"}`, `"action": "Load"}, {"role": "os.files#Files", "target": "os.loader#Loader", "action": "Inspect"}`, 1)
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
