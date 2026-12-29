package loader_test

import (
	"fmt"
	"strconv"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
	"topsinoty.com/modules/libauthpol"
)

type fake struct {
	domains int
	refuse  *int
	answers []string
}

func (platform *fake) Prepare(string, []byte) (string, values.Failure) {
	if platform.refuse != nil && platform.domains >= *platform.refuse {
		return "", values.Rejected(values.Exhausted)
	}

	platform.domains++

	return "domain-" + strconv.Itoa(platform.domains), values.Failure{}
}

func (platform *fake) Dispatch(string, string, uint64) (values.Dispatched, values.Failure) {
	var code int32

	return values.Dispatched{Cause: values.Exit, Code: &code}, values.Failure{}
}

func (platform *fake) Receive(string, string) (values.Received, values.Failure) {
	return values.Received{Payload: []byte{}}, values.Failure{}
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
	return 0, values.Failure{}
}

func (platform *fake) Access(string, string, []byte) ([]byte, values.Failure) {
	return []byte(`{"ok":{}}`), values.Failure{}
}

func bundle(service string) []byte {
	return []byte("bundle " + service)
}

func contract(service string) values.Contract {
	name := "demo#" + service

	if service == "Program" {
		name = loader.Program
	}

	return values.Contract{Service: name, Version: "1", Pin: loader.Pin(bundle(service))}
}

func iface(service string) string {
	lower := strings.ToLower(service)

	return "demo:" + lower + "/" + lower + "@1"
}

var ceiling = values.Limits{MemoryBytes: 1000, Threads: 4, OutstandingCalls: 4}

func fresh() *loader.Loader {
	var catalog []loader.Release

	for _, service := range []string{"A", "B", "C", "D", "F", "Program"} {
		catalog = append(catalog, loader.Release{Contract: contract(service), Interface: iface(service)})
	}

	loading := loader.New("browser-component", catalog, 1<<20)
	loading.Epoch, loading.Ceiling = "e1", ceiling

	for _, role := range []string{"A", "B", "C", "D", "F"} {
		for _, target := range []string{"demo#A", "demo#B", "demo#C"} {
			loading.Approved[libauthpol.Rule{Role: "demo#" + role, Target: target, Action: "Call"}] = true
		}
	}

	return loading
}

func epoch(t *testing.T) *kernel.Kernel {
	t.Helper()

	capacity := values.Capacity{
		Limits:           ceiling,
		MemoryBytes:      4000,
		Threads:          64,
		OutstandingCalls: 64,
		Leases:           64,
		ControlThreads:   1,
		Queue:            4,
		MaxPayloadBytes:  64,
		Budget:           50,
	}

	var booted kernel.Kernel

	if failure := booted.Initialize(kernel.Controller, "e1", "policy", capacity); failure.Failed {
		t.Fatal(reason(failure))
	}

	return &booted
}

func live(booted *kernel.Kernel) *kernel.Epoch {
	current, _ := booted.Epoch()

	return current
}

func system(booted *kernel.Kernel, platform *fake) *kernel.Service {
	return &kernel.Service{Kernel: booted, Platform: platform}
}

type imported struct {
	service  string
	optional bool
}

type spec struct {
	name    string
	imports []imported
	exports []string
	needs   []values.Need
	threads int
}

var specA = spec{name: "a", exports: []string{"A"}, threads: 2}

func triple(service string) string {
	found := contract(service)

	return fmt.Sprintf(
		"{ service = '%s', version = '%s', pin = '%s' }",
		found.Service,
		found.Version,
		found.Pin,
	)
}

func manifest(described spec, image []byte) string {
	var imports, exports, needs []string

	for _, found := range described.imports {
		imports = append(
			imports,
			fmt.Sprintf(
				"{ alias = '%s', optional = %t, contract = %s }",
				iface(found.service),
				found.optional,
				triple(found.service),
			),
		)
	}

	for _, service := range described.exports {
		exports = append(exports, triple(service))
	}

	for _, need := range described.needs {
		needs = append(needs, fmt.Sprintf("{ target = '%s', action = '%s' }", need.Target, need.Action))
	}

	return fmt.Sprintf(
		"name = '%s'\nversion = '1.0.0'\nprofile = 'browser-component'\nimage-pin = '%s'\nimports = [%s]\nexports = [%s]\nneeds = [%s]\n\n[limits]\nmemory-bytes = 100\nthreads = %d\noutstanding-calls = 2\n",
		described.name,
		loader.Pin(image),
		strings.Join(imports, ", "),
		strings.Join(exports, ", "),
		strings.Join(needs, ", "),
		described.threads,
	)
}

func artifact(described spec) []byte {
	var (
		imports, exports []string
		bundles          [][]byte
	)

	for _, found := range described.imports {
		imports = append(imports, iface(found.service))
		bundles = append(bundles, bundle(found.service))
	}

	for _, service := range described.exports {
		exports = append(exports, iface(service))
		bundles = append(bundles, bundle(service))
	}

	image := component.Image(imports, exports, 0)

	return loader.Pack(image, []byte(manifest(described, image)), bundles)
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

func run(booted *kernel.Kernel, platform kernel.Platform) {
	for {
		turn, failure := live(booted).Turn(platform)

		if failure.Failed || turn.Idle {
			return
		}
	}
}
