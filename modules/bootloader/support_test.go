package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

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
	return values.Probed{Profiles: []string{"browser-component"}, Facilities: facilities, Bounds: bounds}, values.Failure{}
}

func (platform *fake) Prepare(string, []byte) (string, values.Failure) {
	platform.domains++
	return "domain-" + strconv.Itoa(platform.domains), values.Failure{}
}

func (platform *fake) Dispatch(_, thread string, _ uint64) (values.Dispatched, values.Failure) {
	if len(platform.traps) == 0 {
		var code int32
		return values.Dispatched{Cause: values.Exit, Code: &code}, values.Failure{}
	}
	next := platform.traps[0]
	platform.traps = platform.traps[1:]
	payload := strings.ReplaceAll(next.payload, "$thread", thread)
	platform.pending = []values.Received{{Alias: next.alias, Operation: next.operation, Payload: []byte(payload)}}
	return values.Dispatched{Cause: values.Trap}, values.Failure{}
}

func (platform *fake) Receive(string, string) (values.Received, values.Failure) {
	if len(platform.pending) == 0 {
		return values.Received{Payload: []byte{}}, values.Failure{}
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

func started(t *testing.T, boot *controller, given settings, requested plan, platform *fake) string {
	t.Helper()
	epoch, failure := boot.start(given, requested, platform.system())
	expect(t, failure, "ok")
	return epoch
}
