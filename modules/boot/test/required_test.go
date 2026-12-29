package boot_test

import (
	"testing"

	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/libauthpol"
)

func Test_every_loader_operation_refuses_an_absent_argument_itself(t *testing.T) {
	operations := []string{
		"Require", "GetRelease", "Locate", "Deactivate", "Cancel",
		"Activate", "Unload", "Inspect", "Load", "Replace",
		"Open", "Show", "Input", "Launch",
	}

	half := map[string]string{
		"Require": `{"role":{"service":"s","version":"v"}}`,
		"Replace": `{"instance":"i"}`,
	}

	var (
		approve []libauthpol.Rule
		asks    []string
		wants   []string
	)

	for _, operation := range operations {
		approve = append(approve, libauthpol.Rule{Role: filesRole, Target: loaderRole, Action: operation})

		for _, payload := range []string{"{}", "{", half[operation]} {
			if payload == "" {
				continue
			}

			reason := "MISSING"

			if payload == "{" || operation == "Inspect" || operation == "Load" {
				reason = "INVALID"
			}

			asks = append(asks, asking(loaderRole, operation, payload))
			wants = append(wants, `{"err":{"rejected":{"reason":"`+reason+`"}}}`)
		}
	}

	asks = append(asks, asking(loaderRole, "ListReleases", "{"))
	wants = append(wants, `{"err":{"rejected":{"reason":"INVALID"}}}`)
	approve = append(approve, libauthpol.Rule{Role: filesRole, Target: loaderRole, Action: "ListReleases"})

	given := desktopSettings(t)
	given.Policy = core.Policy{ID: "desktop", Approve: approve}
	controller, system := powered(asks...)
	seed := artifact(t, []imported{{loaderRole, append(operations, "ListReleases")}}, 0)

	started(t, controller, given, seeded(t, seed))

	if len(system.Answers) != len(asks) {
		t.Fatal(len(system.Answers), len(asks))
	}

	for index, answer := range system.Answers {
		if answer != wants[index] {
			t.Error(asks[index], answer)
		}
	}
}
