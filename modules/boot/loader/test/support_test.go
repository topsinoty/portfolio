package loader_test

import (
	"fmt"
	"strconv"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
	"topsinoty.com/modules/libauthpol"
)

type fake struct {
	domains int
	refuse  *int
	answers []string
	entered []string
	outcome string
}

func (platform *fake) Prepare(string, []byte) (string, error) {
	if platform.refuse != nil && platform.domains >= *platform.refuse {
		return "", values.Exhausted
	}

	platform.domains++

	return "domain-" + strconv.Itoa(platform.domains), nil
}

func (platform *fake) Dispatch(string, string, uint64) (values.Dispatched, error) {
	var code int32

	return values.Dispatched{Cause: values.Exit, Code: &code}, nil
}

func (platform *fake) Receive(string, string) (values.Received, error) {
	return values.Received{Payload: []byte(platform.outcome)}, nil
}

func (platform *fake) Transfer(_, _, entry string, payload []byte) error {
	if entry == "" {
		platform.answers = append(platform.answers, string(payload))
	} else {
		platform.entered = append(platform.entered, entry+" "+string(payload))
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
	return 0, nil
}

func (platform *fake) Access(string, string, []byte) ([]byte, error) {
	return []byte(`{"ok":{}}`), nil
}

func bundle(service string) []byte {
	return []byte("bundle " + service)
}

func contract(service string) values.Contract {
	name := "demo#" + service

	switch service {
	case "Program":
		name = loader.Program

	case "Application":
		name = loader.Application
	}

	return values.Contract{Service: name, Version: "1", Pin: values.Pin(bundle(service))}
}

func iface(service string) string {
	lower := strings.ToLower(service)

	return "demo:" + lower + "/" + lower + "@1"
}

var ceiling = values.Limits{MemoryBytes: 1000, Threads: 4, OutstandingCalls: 4}

func catalog() []loader.Release {
	var releases []loader.Release

	for _, service := range []string{"A", "B", "C", "D", "F", "Program", "Application"} {
		releases = append(releases, loader.Release{Contract: contract(service), Interface: iface(service)})
	}

	return releases
}

func fresh(service loader.Kernel) *loader.Loader {
	approved := libauthpol.Policy{}

	for _, role := range []string{"A", "B", "C", "D", "F"} {
		for _, target := range []string{"demo#A", "demo#B", "demo#C"} {
			approved[libauthpol.Rule{Role: "demo#" + role, Target: target, Action: "Call"}] = true
		}
	}

	staging := loader.NewStaging("browser-component", catalog(), 1<<20)

	return loader.New("e1", staging, loader.Policy{Ceiling: ceiling, Approved: approved}, service)
}

func assembled(t *testing.T) (*loader.Loader, *kernel.Kernel, *fake) {
	t.Helper()

	booted, platform := epoch(t), &fake{}

	return fresh(system(booted, platform)), booted, platform
}

func stage(t *testing.T, loading interface{ Load([]byte) (string, error) }, described spec) {
	t.Helper()

	_, err := loading.Load(artifact(described))
	test.Expect(t, err, "ok")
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

	if err := booted.Initialize(kernel.Controller, "e1", "policy", capacity); err != nil {
		t.Fatal(err)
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
		values.Pin(image),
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

func run(booted *kernel.Kernel, platform kernel.Platform) {
	for {
		turn, err := live(booted).Turn(platform)

		if err != nil || turn.Idle {
			return
		}
	}
}
