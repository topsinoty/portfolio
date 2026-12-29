package boot_test

import (
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
)

const (
	applicationRole = "os.application#Application"
	programRole     = "os.program#Program"
	journalRole     = "os.journal#Journal"
	processRole     = "os.process#Process"
)

func (system *machine) know(t *testing.T, seeds [][]byte) {
	t.Helper()

	for _, seed := range seeds {
		found, err := admitting(t).Load(seed)
		test.Expect(t, err, "ok")

		system.names[found.Module] = found.Manifest.Name
	}
}

func acted(t *testing.T) (*core.Controller, *machine) {
	t.Helper()

	controller, system, _ := operating(t)

	return controller, system
}

func operating(t *testing.T) (*core.Controller, *machine, string) {
	t.Helper()

	controller, system := powered()
	wants := []imported{
		{loaderRole, []string{"Open", "Show", "Input", "Launch", "Cancel", "Require"}},
		{processRole, []string{"Kill"}},
		{filesRole, []string{"Read"}},
		{programRole, []string{"Run"}},
	}

	app := packed(t, "app", applicationRole, wants, 2)

	requested := emptyPlan()
	requested.Roles = []values.Contract{release(t, desktopRole).Contract, release(t, journalRole).Contract}
	requested.Seeds = [][]byte{
		packed(t, "journal", journalRole, nil, 0),
		packed(t, "desk", desktopRole, wants[:3], 1),
		app,
		packed(t, "tool", programRole, wants[:2], 3),
		packed(t, "twin", applicationRole, nil, 4),
		packed(t, "twin", applicationRole, nil, 5),
		packed(t, "files", filesRole, nil, 6),
	}

	system.know(t, requested.Seeds)

	chosen, err := admitting(t).Load(app)
	test.Expect(t, err, "ok")

	requested.Choices = []core.Choice{{Role: release(t, applicationRole).Contract, Module: chosen.Module}}
	given := desktopSettings(t)
	given.Policy = core.Policy{ID: "desktop"}

	for _, role := range []string{desktopRole, applicationRole, programRole} {
		for _, wanted := range wants {
			for _, action := range wanted.actions {
				rule := loader.Rule{Role: role, Target: wanted.service, Action: action}
				given.Policy.Approve = append(given.Policy.Approve, rule)
			}
		}
	}

	epoch := started(t, controller, given, requested)

	return controller, system, epoch
}
