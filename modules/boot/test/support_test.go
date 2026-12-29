package boot_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/test/standin"
)

type machine struct {
	*standin.Kernel
	names    map[string]string
	initial  []string
	refusing bool
	crashing bool
	weaken   func(*core.Bounds)
}

func powered(initial ...string) (*core.Controller, *machine) {
	system := &machine{initial: initial, names: map[string]string{}}
	system.Kernel = standin.New(system.behave)

	return core.New(system, adapters.Encoding{}), system
}

func (system *machine) Probe() (core.Probed, error) {
	bounds := core.Bounds{
		TicksPerSecond:  1000,
		InterruptTicks:  1,
		TransitionTicks: transition,
		MaxPayloadBytes: 50_331_648,
		Limits:          loader.Limits{MemoryBytes: 268_435_456, Threads: 16, OutstandingCalls: 64},
	}

	if system.weaken != nil {
		system.weaken(&bounds)
	}

	return core.Probed{
		Profiles:   []string{"browser-component"},
		Facilities: []string{"os.network#Network", "os.presentation#Presentation", "os.storage#Storage"},
		Bounds:     bounds,
	}, nil
}

func (system *machine) behave(entered standin.Entered) standin.Behaviour {
	behaviour := standin.Behaviour{Result: `{"ok":{"code":7}}`}

	switch entered.Operation {
	case "":
		if len(system.Spawned) == 0 {
			behaviour.Steps = system.initial
		}

		return behaviour

	case "OpenDesktop", "Finish":
		return behaviour

	case "Record":
		if system.crashing {
			behaviour.Steps = []string{"crash"}
		}

		if system.refusing {
			behaviour.Result = `{"err":{"rejected":{"reason":"BUSY"}}}`
		}

		return behaviour
	}

	var given struct {
		Text      string   `json:"text"`
		Arguments []string `json:"arguments"`
	}

	_ = json.Unmarshal([]byte(entered.Payload), &given)

	switch system.names[entered.Module] {
	case "desk":
		behaviour.Steps = []string{asking(loaderRole, entered.Operation, entered.Payload)}

		if entered.Operation == "crash" || entered.Operation == "hang" {
			behaviour.Steps = []string{entered.Operation}
		}

	case "app":
		behaviour.Steps = strings.Fields(given.Text)

	case "tool":
		behaviour.Steps = given.Arguments

	case "files":
		behaviour.Steps = []string{"hang"}
	}

	return behaviour
}

func asking(service, operation, payload string) string {
	return service + "." + operation + ":" + payload
}

func shipped(t *testing.T, path string) []byte {
	t.Helper()

	text, err := os.ReadFile(filepath.Join(root, path))

	if err != nil {
		t.Fatal(err)
	}

	return text
}

func trusted(t *testing.T) []loader.Release {
	t.Helper()

	var entries []struct {
		values.Contract
		Interface string `json:"interface"`
	}

	if err := json.Unmarshal(shipped(t, "os/share/contracts/catalog.json"), &entries); err != nil {
		t.Fatal(err)
	}

	var releases []loader.Release

	for _, entry := range entries {
		bundle := shipped(t, "os/share/contracts/bundles/"+filepath.Base(entry.Interface)+".json")
		releases = append(
			releases,
			loader.Release{Contract: entry.Contract, Interface: entry.Interface, Bundle: bundle},
		)
	}

	return releases
}

func release(t *testing.T, service string) loader.Release {
	t.Helper()
	releases := trusted(t)

	at := slices.IndexFunc(releases, func(found loader.Release) bool {
		return found.Contract.Service == service
	})

	if at < 0 {
		t.Fatal(service)
	}

	return releases[at]
}

func admitting(t *testing.T) *loader.Staging {
	t.Helper()

	return loader.NewStaging("browser-component", trusted(t), 32<<20)
}

func decided(t *testing.T, text []byte) core.Policy {
	t.Helper()

	var policy core.Policy

	if err := json.Unmarshal(text, &policy); err != nil {
		t.Fatal(err)
	}

	return policy
}

func desktopSettings(t *testing.T) core.Settings {
	t.Helper()

	return core.Settings{
		Profile:  shipped(t, "os/etc/profile.toml"),
		Policy:   decided(t, shipped(t, "os/etc/policy.json")),
		Releases: trusted(t),
	}
}

func settingsWith(t *testing.T, policyText string) core.Settings {
	t.Helper()
	given := desktopSettings(t)
	given.Policy = decided(t, []byte(policyText))

	return given
}

func emptyPlan() core.Plan {
	return core.Plan{Profile: "browser-component", Policy: "desktop"}
}

func started(
	t *testing.T,
	controller *core.Controller,
	given core.Settings,
	requested core.Plan,
) string {
	t.Helper()

	epoch, err := controller.Start(given, requested)
	test.Expect(t, err, "ok")

	return epoch
}
