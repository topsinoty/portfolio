package boot_test

import (
	"encoding/json"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/libauthpol"
)

func Test_every_operation_refuses_an_absent_argument_itself(t *testing.T) {
	asked := []imported{
		{"os.process#Process", []string{"Inspect", "Suspend", "Resume", "Kill", "Wait", "ForkThread"}},
		{"os.kernel#Kernel", []string{"Grant", "Revoke", "Reserve", "Release"}},
		{loaderRole, []string{
			"Require", "GetRelease", "Locate", "Deactivate", "Cancel",
			"Activate", "Unload", "Inspect", "Load", "Replace",
		}},
	}

	half := map[string]string{
		"ForkThread": `{"process":"p"}`,
		"Grant":      `{"right":{"subject":"s","target":"t"}}`,
		"Reserve":    `{"process":"p","resource":"r"}`,
		"Require":    `{"role":{"service":"s","version":"v"}}`,
		"Replace":    `{"instance":"i"}`,
	}

	reasons := map[string]string{
		"os.process#Process ForkThread": "INVALID",
		"os.kernel#Kernel Reserve":      "DENIED",
		"os.kernel#Kernel Release":      "CLOSED",
		"os.loader#Loader Inspect":      "INVALID",
		"os.loader#Loader Load":         "INVALID",
	}

	approve := []libauthpol.Rule{}

	var (
		traps      []scriptedTrap
		operations []string
		wants      []string
	)

	for _, wanted := range asked {
		alias := release(t, wanted.service).Interface

		for _, operation := range wanted.actions {
			want, listed := reasons[wanted.service+" "+operation]

			if !listed {
				want = "MISSING"
			}

			approve = append(approve, libauthpol.Rule{
				Role:   "os.files#Files",
				Target: wanted.service,
				Action: operation,
			})

			for _, payload := range []string{"{}", "{", half[operation]} {
				if payload == "" {
					continue
				}

				reason := want

				if payload == "{" {
					reason = "INVALID"
				}

				traps = append(traps, scriptedTrap{alias: alias, operation: operation, payload: payload})
				operations = append(operations, operation+" "+payload)
				wants = append(wants, `{"err":{"rejected":{"reason":"`+reason+`"}}}`)
			}
		}
	}

	policy, broken := json.Marshal(map[string]any{
		"id":         "desktop",
		"approve":    approve,
		"facilities": []loader.Facility{},
	})

	if broken != nil {
		t.Fatal(broken)
	}

	platform := &fake{traps: traps}
	seed := artifact(t, asked, 0)

	started(t, &boot.Controller{}, trapSettings(t, string(policy)), seeded(t, seed), platform)

	if len(platform.answers) != len(operations) {
		t.Fatal(len(platform.answers), len(operations))
	}

	for index, answer := range platform.answers {
		if answer != wants[index] {
			t.Error(operations[index], answer)
		}
	}
}
