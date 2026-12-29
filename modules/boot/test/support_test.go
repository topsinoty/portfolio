package boot_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

type scriptedTrap struct {
	alias     string
	operation string
	payload   string
}

type fake struct {
	clock          uint64
	domains        int
	dispatched     int
	images         [][]byte
	interruptTicks uint64
	weaken         func(*values.Bounds)
	traps          []scriptedTrap
	pending        []values.Received
	answers        []string
	service        *kernel.Service
}

type machine struct {
	*kernel.Service
	platform *fake
}

func (platform *fake) system() machine {
	if platform.service == nil {
		platform.service = &kernel.Service{Kernel: &kernel.Kernel{}, Platform: platform}
	}

	return machine{Service: platform.service, platform: platform}
}

func (found machine) Now() (uint64, error) {
	return found.platform.Now()
}

func (found machine) Probe() (values.Probed, error) {
	bounds := values.Bounds{
		TicksPerSecond:  1000,
		InterruptTicks:  max(found.platform.interruptTicks, 1),
		TransitionTicks: 5000,
		MaxPayloadBytes: 50_331_648,
		Limits:          values.Limits{MemoryBytes: 268_435_456, Threads: 16, OutstandingCalls: 64},
	}

	if found.platform.weaken != nil {
		found.platform.weaken(&bounds)
	}

	facilities := []string{"os.presentation#Presentation", "os.storage#Storage"}

	return values.Probed{
		Profiles:   []string{"browser-component"},
		Facilities: facilities,
		Bounds:     bounds,
	}, nil
}

func (platform *fake) Prepare(_ string, image []byte) (string, error) {
	platform.images = append(platform.images, image)
	platform.domains++

	return "domain-" + strconv.Itoa(platform.domains), nil
}

func (platform *fake) Dispatch(_, thread string, _ uint64) (values.Dispatched, error) {
	platform.dispatched++

	if len(platform.traps) == 0 {
		var code int32

		return values.Dispatched{Cause: values.Exit, Code: &code}, nil
	}

	next := platform.traps[0]
	platform.traps = platform.traps[1:]
	payload := strings.ReplaceAll(next.payload, "$thread", thread)
	platform.pending = []values.Received{
		{Alias: next.alias, Operation: next.operation, Payload: []byte(payload)},
	}

	return values.Dispatched{Cause: values.Trap}, nil
}

func (platform *fake) Receive(string, string) (values.Received, error) {
	if len(platform.pending) == 0 {
		return values.Received{Payload: []byte(`{"ok":{}}`)}, nil
	}

	received := platform.pending[0]
	platform.pending = platform.pending[1:]

	return received, nil
}

func (platform *fake) Transfer(_, _, entry string, payload []byte) error {
	if entry == "" {
		platform.answers = append(platform.answers, string(payload))
	}

	return nil
}

func (platform *fake) Interrupt(string) error {
	return nil
}

func (platform *fake) Discard(string) error {
	return nil
}

func (platform *fake) Now() (uint64, error) {
	platform.clock++

	return platform.clock, nil
}

func (platform *fake) Access(string, string, []byte) ([]byte, error) {
	return []byte(`{"ok":{}}`), nil
}

func powered() (*boot.Controller, *fake) {
	platform := &fake{}

	return boot.New(platform.system()), platform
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

func decided(t *testing.T, text []byte) boot.Policy {
	t.Helper()

	var policy boot.Policy

	if err := json.Unmarshal(text, &policy); err != nil {
		t.Fatal(err)
	}

	return policy
}

func desktopSettings(t *testing.T) boot.Settings {
	t.Helper()

	return boot.Settings{
		Profile:  shipped(t, "os/etc/profile.toml"),
		Policy:   decided(t, shipped(t, "os/etc/policy.json")),
		Releases: trusted(t),
	}
}

func trapSettings(t *testing.T, policyText string) boot.Settings {
	t.Helper()
	given := desktopSettings(t)
	given.Policy = decided(t, []byte(policyText))

	return given
}

func emptyPlan() boot.Plan {
	return boot.Plan{Profile: "browser-component", Policy: "desktop"}
}

func started(
	t *testing.T,
	controller *boot.Controller,
	given boot.Settings,
	requested boot.Plan,
) string {
	t.Helper()

	epoch, err := controller.Start(given, requested)
	test.Expect(t, err, "ok")

	return epoch
}
