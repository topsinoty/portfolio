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

func (found machine) Now() (uint64, values.Failure) {
	return found.platform.Now()
}

func (found machine) Probe() (values.Probed, values.Failure) {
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
	}, values.Failure{}
}

func (platform *fake) Prepare(_ string, image []byte) (string, values.Failure) {
	platform.images = append(platform.images, image)
	platform.domains++

	return "domain-" + strconv.Itoa(platform.domains), values.Failure{}
}

func (platform *fake) Dispatch(_, thread string, _ uint64) (values.Dispatched, values.Failure) {
	platform.dispatched++

	if len(platform.traps) == 0 {
		var code int32

		return values.Dispatched{Cause: values.Exit, Code: &code}, values.Failure{}
	}

	next := platform.traps[0]
	platform.traps = platform.traps[1:]
	payload := strings.ReplaceAll(next.payload, "$thread", thread)
	platform.pending = []values.Received{
		{Alias: next.alias, Operation: next.operation, Payload: []byte(payload)},
	}

	return values.Dispatched{Cause: values.Trap}, values.Failure{}
}

func (platform *fake) Receive(string, string) (values.Received, values.Failure) {
	if len(platform.pending) == 0 {
		return values.Received{Payload: []byte(`{"ok":{}}`)}, values.Failure{}
	}

	received := platform.pending[0]
	platform.pending = platform.pending[1:]

	return received, values.Failure{}
}

func (platform *fake) Transfer(_, _, entry string, payload []byte) values.Failure {
	if entry == "" {
		platform.answers = append(platform.answers, string(payload))
	}

	return values.Failure{}
}

func (platform *fake) Interrupt(string) values.Failure {
	return values.Failure{}
}

func (platform *fake) Discard(string) values.Failure {
	return values.Failure{}
}

func (platform *fake) Now() (uint64, values.Failure) {
	platform.clock++

	return platform.clock, values.Failure{}
}

func (platform *fake) Access(string, string, []byte) ([]byte, values.Failure) {
	return []byte(`{"ok":{}}`), values.Failure{}
}

func reason(failure values.Failure) string {
	switch {
	case !failure.Failed:
		return "ok"
	case failure.Interrupted:
		return failure.Ending.String()
	}

	return failure.Reason.String()
}

func expect(t *testing.T, failure values.Failure, want string) {
	t.Helper()

	if got := reason(failure); got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func shipped(t *testing.T, path string) []byte {
	t.Helper()

	text, failure := os.ReadFile(filepath.Join(root, path))

	if failure != nil {
		t.Fatal(failure)
	}

	return text
}

func trusted(t *testing.T) []loader.Release {
	t.Helper()

	var entries []struct {
		values.Contract
		Interface string `json:"interface"`
	}

	if failure := json.Unmarshal(shipped(t, "os/share/contracts/catalog.json"), &entries); failure != nil {
		t.Fatal(failure)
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

func admitting(t *testing.T) *loader.Loader {
	t.Helper()

	return loader.New("browser-component", trusted(t), 32<<20)
}

func desktopSettings(t *testing.T) boot.Settings {
	t.Helper()

	var bundles [][]byte

	for _, found := range trusted(t) {
		bundles = append(bundles, found.Bundle)
	}

	return boot.Settings{
		Profile: shipped(t, "os/etc/profile.toml"),
		Policy:  shipped(t, "os/etc/policy.json"),
		Catalog: shipped(t, "os/share/contracts/catalog.json"),
		Bundles: bundles,
	}
}

func trapSettings(t *testing.T, policyText string) boot.Settings {
	t.Helper()
	given := desktopSettings(t)
	given.Policy = []byte(policyText)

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
	platform *fake,
) string {
	t.Helper()

	epoch, failure := controller.Start(given, requested, platform.system())
	expect(t, failure, "ok")

	return epoch
}
