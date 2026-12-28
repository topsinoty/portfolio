package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"topsinoty.com/modules/bootloader/kernel"
)

type scriptedTrap struct {
	alias     string
	operation string
	payload   string
}

type fake struct {
	clock          uint64
	domains        int
	interruptTicks uint64
	weaken         func(*kernel.Bounds)
	traps          []scriptedTrap
	pending        []kernel.Received
	answers        []string
}

func (platform *fake) Probe() (kernel.Probed, kernel.Failure) {
	bounds := kernel.Bounds{
		TicksPerSecond:  1000,
		InterruptTicks:  max(platform.interruptTicks, 1),
		TransitionTicks: 5000,
		MaxPayloadBytes: 50_331_648,
		Limits:          kernel.Limits{MemoryBytes: 268_435_456, Threads: 16, OutstandingCalls: 64},
	}
	if platform.weaken != nil {
		platform.weaken(&bounds)
	}
	facilities := []string{"os.presentation#Presentation", "os.storage#Storage"}
	return kernel.Probed{Profiles: []string{"browser-component"}, Facilities: facilities, Bounds: bounds}, kernel.Failure{}
}

func (platform *fake) Prepare(string, []byte) (string, kernel.Failure) {
	platform.domains++
	return "domain-" + strconv.Itoa(platform.domains), kernel.Failure{}
}

func (platform *fake) Dispatch(_, thread string, _ uint64) (kernel.Dispatched, kernel.Failure) {
	if len(platform.traps) == 0 {
		var code int32
		return kernel.Dispatched{Cause: kernel.Exit, Code: &code}, kernel.Failure{}
	}
	next := platform.traps[0]
	platform.traps = platform.traps[1:]
	payload := strings.ReplaceAll(next.payload, "$thread", thread)
	platform.pending = []kernel.Received{{Alias: next.alias, Operation: next.operation, Payload: []byte(payload)}}
	return kernel.Dispatched{Cause: kernel.Trap}, kernel.Failure{}
}

func (platform *fake) Receive(string, string) (kernel.Received, kernel.Failure) {
	if len(platform.pending) == 0 {
		return kernel.Received{Payload: []byte{}}, kernel.Failure{}
	}
	received := platform.pending[0]
	platform.pending = platform.pending[1:]
	return received, kernel.Failure{}
}

func (platform *fake) Transfer(_, _, entry string, payload []byte) kernel.Failure {
	if entry == "" {
		platform.answers = append(platform.answers, string(payload))
	}
	return kernel.Failure{}
}

func (platform *fake) Interrupt(string) kernel.Failure {
	return kernel.Failure{}
}

func (platform *fake) Discard(string) kernel.Failure {
	return kernel.Failure{}
}

func (platform *fake) Now() (uint64, kernel.Failure) {
	platform.clock++
	return platform.clock, kernel.Failure{}
}

func (platform *fake) Access(string, string, []byte) ([]byte, kernel.Failure) {
	return []byte(`{"ok":{}}`), kernel.Failure{}
}

func reason(failure kernel.Failure) string {
	switch {
	case !failure.Failed:
		return "ok"
	case failure.Interrupted:
		return failure.Ending.String()
	}
	return failure.Reason.String()
}

func expect(t *testing.T, failure kernel.Failure, want string) {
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

func desktopSettings(t *testing.T) settings {
	t.Helper()
	catalog := shipped(t, "os/share/contracts/catalog.json")
	var releases []struct {
		Interface string `json:"interface"`
	}
	if failure := json.Unmarshal(catalog, &releases); failure != nil {
		t.Fatal(failure)
	}
	var bundles [][]byte
	for _, release := range releases {
		bundles = append(bundles, shipped(t, "os/share/contracts/bundles/"+filepath.Base(release.Interface)+".json"))
	}
	return settings{profile: shipped(t, "os/etc/profile.toml"), policy: shipped(t, "os/etc/policy.toml"), catalog: catalog, bundles: bundles}
}

func trapSettings(t *testing.T, policyText string) settings {
	t.Helper()
	given := desktopSettings(t)
	given.policy = []byte(policyText)
	return given
}

func configured(t *testing.T) *controller {
	t.Helper()
	boot := &controller{}
	expect(t, boot.configure(desktopSettings(t)), "ok")
	return boot
}

func emptyPlan() plan {
	return plan{profile: "browser-component", policy: "desktop"}
}

func started(t *testing.T, boot *controller, given settings, requested plan, platform kernel.Platform) string {
	t.Helper()
	epoch, failure := boot.start(given, requested, platform)
	expect(t, failure, "ok")
	return epoch
}
