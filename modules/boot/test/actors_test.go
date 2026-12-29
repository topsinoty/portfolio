package boot_test

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
	"topsinoty.com/modules/libauthpol"
)

const (
	applicationRole = "os.application#Application"
	programRole     = "os.program#Program"
	journalRole     = "os.journal#Journal"
	processRole     = "os.process#Process"
)

type handled struct {
	domain    string
	operation string
	payload   string
}

type actors struct {
	*fake
	images    map[string]string
	modules   map[string]string
	acting    map[string]string
	discarded []string
	steps     map[string][]string
	result    map[string]string
	trapped   map[string]values.Received
	handled   []handled
	released  []string
	untaken   map[string]bool
	refusing  bool
	crashing  bool
	stuck     string
}

func (stage *actors) Prepare(profile string, image []byte) (string, error) {
	domain, err := stage.fake.Prepare(profile, image)
	stage.acting[domain] = stage.images[values.Pin(image)]

	return domain, err
}

func (stage *actors) Discard(domain string) error {
	if domain == stage.stuck {
		return values.Failed
	}

	stage.discarded = append(stage.discarded, domain)

	return nil
}

func (stage *actors) Transfer(domain, thread, entry string, payload []byte) error {
	if entry == "" {
		stage.result[thread] = string(payload)

		return stage.fake.Transfer(domain, thread, entry, payload)
	}

	var given struct {
		Text      string   `json:"text"`
		Arguments []string `json:"arguments"`
	}

	_, operation, _ := strings.Cut(entry, "#")
	stage.handled = append(stage.handled, handled{domain, operation, string(payload)})
	stage.result[thread] = `{"ok":{"code":7}}`

	if err := json.Unmarshal(payload, &given); err != nil {
		return err
	}

	switch stage.acting[domain] {
	case "desk":
		stage.steps[thread] = []string{operation + ":" + string(payload)}
	case "app":
		stage.steps[thread] = strings.Fields(given.Text)
	case "tool":
		stage.steps[thread] = given.Arguments
	}

	if operation == "OpenDesktop" || operation == "Finish" {
		stage.steps[thread] = nil
	}

	if operation == "Record" && stage.crashing {
		stage.steps[thread] = []string{"crash"}
	}

	if operation == "Record" && stage.refusing {
		stage.result[thread] = `{"err":{"rejected":{"reason":"BUSY"}}}`
	}

	return nil
}

func (stage *actors) Dispatch(_, thread string, _ uint64) (values.Dispatched, error) {
	var code int32

	steps := stage.steps[thread]

	if len(steps) == 0 {
		return values.Dispatched{Cause: values.Exit, Code: &code}, nil
	}

	operation, payload, asks := strings.Cut(steps[0], ":")

	switch {
	case strings.HasPrefix(steps[0], "crash"):
		return values.Dispatched{Cause: values.Fault}, nil

	case asks:
		alias := "os:loader/loader@0.5.0"

		if operation == "Kill" {
			alias = "os:process/process@0.5.0"
		}

		stage.trapped[thread] = values.Received{
			Alias:     alias,
			Operation: operation,
			Payload:   []byte(payload),
		}

	case !slices.Contains(stage.released, steps[0]):
		return values.Dispatched{Cause: values.Yield}, nil
	}

	stage.steps[thread] = steps[1:]

	if asks {
		return values.Dispatched{Cause: values.Trap}, nil
	}

	return values.Dispatched{Cause: values.Yield}, nil
}

func (stage *actors) Receive(_, thread string) (values.Received, error) {
	if trapped, found := stage.trapped[thread]; found {
		delete(stage.trapped, thread)

		return trapped, nil
	}

	return values.Received{Payload: []byte(stage.result[thread])}, nil
}

type counting struct {
	machine
	stage *actors
}

func (found counting) Invoke(provider string, request values.Request) (string, error) {
	call, err := found.machine.Invoke(provider, request)

	if err == nil {
		found.stage.untaken[call] = true
	}

	return call, err
}

func (found counting) Take(call string) ([]byte, bool, error) {
	outcome, taken, err := found.machine.Take(call)

	if taken {
		delete(found.stage.untaken, call)
	}

	return outcome, taken, err
}

func acted(t *testing.T) (*boot.Controller, *actors) {
	t.Helper()

	controller, stage, _ := operating(t)

	return controller, stage
}

func operating(t *testing.T) (*boot.Controller, *actors, string) {
	t.Helper()

	stage := &actors{
		fake:    &fake{},
		images:  map[string]string{},
		modules: map[string]string{},
		acting:  map[string]string{},
		steps:   map[string][]string{},
		result:  map[string]string{},
		trapped: map[string]values.Received{},
		untaken: map[string]bool{},
	}

	stage.service = &kernel.Service{Kernel: &kernel.Kernel{}, Platform: stage}

	asking := []imported{
		{loaderRole, []string{"Open", "Show", "Input", "Launch", "Cancel", "Require"}},
		{processRole, []string{"Kill"}},
	}

	app := packed(t, "app", applicationRole, asking, 2)

	requested := emptyPlan()
	requested.Roles = []values.Contract{release(t, desktopRole).Contract, release(t, journalRole).Contract}
	requested.Seeds = [][]byte{
		packed(t, "journal", journalRole, nil, 0),
		packed(t, "desk", desktopRole, asking, 1),
		app,
		packed(t, "tool", programRole, asking, 3),
		packed(t, "twin", applicationRole, nil, 4),
		packed(t, "twin", applicationRole, nil, 5),
	}

	for _, seed := range requested.Seeds {
		found, err := admitting(t).Inspect(seed)
		test.Expect(t, err, "ok")
		stage.images[found.Manifest.ImagePin] = found.Manifest.Name
		stage.modules[found.Module] = found.Manifest.Name
	}

	chosen, err := admitting(t).Inspect(app)
	test.Expect(t, err, "ok")

	requested.Choices = []boot.Choice{{Role: release(t, applicationRole).Contract, Module: chosen.Module}}
	given := desktopSettings(t)
	given.Policy = boot.Policy{ID: "desktop"}

	for _, role := range []string{desktopRole, applicationRole, programRole} {
		for _, wanted := range asking {
			for _, action := range wanted.actions {
				rule := libauthpol.Rule{Role: role, Target: wanted.service, Action: action}
				given.Policy.Approve = append(given.Policy.Approve, rule)
			}
		}
	}

	controller := boot.New(counting{machine: stage.system(), stage: stage})
	epoch := started(t, controller, given, requested)

	return controller, stage, epoch
}
