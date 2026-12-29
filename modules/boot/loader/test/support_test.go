package loader_test

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/boot/loader/test/component"
	"topsinoty.com/modules/boot/test/standin"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

const (
	programService     = "os.program#Program"
	applicationService = "os.application#Application"
	transition         = 100
)

type assembly struct {
	*loader.Loader
	staging *loader.Staging
	kernel  *standin.Kernel
	holding bool
	result  string
}

func bundle(service string) []byte {
	return []byte("bundle " + service)
}

func contract(service string) values.Contract {
	name := "demo#" + service

	switch service {
	case "Program":
		name = programService

	case "Application":
		name = applicationService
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

func newStaging() *loader.Staging {
	return loader.NewStaging("browser-component", catalog(), 1<<20)
}

func approving() loader.Policy {
	approved := libauthpol.Policy{}

	for _, role := range []string{"A", "B", "C", "D", "F"} {
		for _, target := range []string{"demo#A", "demo#B", "demo#C", programService} {
			for _, action := range []string{"Call", "Run"} {
				approved[libauthpol.Rule{Role: "demo#" + role, Target: target, Action: action}] = true
			}
		}
	}

	return loader.Policy{Ceiling: ceiling, Approved: approved, TransitionTicks: transition}
}

func assembled(t *testing.T) *assembly {
	t.Helper()

	return assembledWith(t, approving())
}

func assembledWith(t *testing.T, policy loader.Policy) *assembly {
	t.Helper()

	loading := &assembly{staging: newStaging(), result: `{"ok":{}}`}
	loading.kernel = standin.New(loading.behave)
	loading.Loader = loader.New("e1", loading.staging, policy, loading.kernel, adapters.Encoding{})
	test.Expect(t, loading.kernel.Initialize("e1", "policy", core.Capacity{}), "ok")

	return loading
}

func (loading *assembly) behave(entered standin.Entered) standin.Behaviour {
	behaviour := standin.Behaviour{Result: loading.result}

	if loading.holding && entered.Operation != "" {
		behaviour.Steps = []string{"hold"}
	}

	return behaviour
}

func (loading *assembly) stage(t *testing.T, described spec) string {
	t.Helper()

	stage, err := loading.staging.Load(artifact(described))
	test.Expect(t, err, "ok")

	return stage.Module
}

func (loading *assembly) require(t *testing.T, service string) (instance, process string) {
	t.Helper()

	instance, err := loading.Require(contract(service))
	test.Expect(t, err, "ok")
	process, err = loading.Locate(instance)
	test.Expect(t, err, "ok")

	return instance, process
}

func (loading *assembly) run(t *testing.T) {
	t.Helper()

	_, err := loading.kernel.Run(50)
	test.Expect(t, err, "ok")
}

func (loading *assembly) applyChanges(t *testing.T, now uint64) bool {
	t.Helper()

	moved, err := loading.ApplyProcessChanges(now)
	test.Expect(t, err, "ok")

	return moved
}

type fields map[string]any

type answer struct {
	Module      string
	Instance    string
	Process     string
	Replacement string
}

func (loading *assembly) request(t *testing.T, caller, operation string, input fields) (call string) {
	t.Helper()

	call, err := loading.kernel.AskLoader(caller, loader.Request{
		Service:   "os.loader#Loader",
		Operation: operation,
		Payload:   values.Encode(input),
	})

	test.Expect(t, err, "ok")
	_, err = loading.ServeRequests(0)
	test.Expect(t, err, "ok")

	return call
}

func (loading *assembly) outcome(t *testing.T, call string) (answer, error) {
	t.Helper()

	outcome, answered, _ := loading.kernel.Take(call)

	if !answered {
		t.Fatal("no answer")
	}

	var found answer

	output, err := values.Decode(outcome)
	_ = json.Unmarshal(output, &found)

	return found, err
}

func (loading *assembly) ask(t *testing.T, caller, operation string, input fields) (answer, error) {
	t.Helper()

	return loading.outcome(t, loading.request(t, caller, operation, input))
}

func (loading *assembly) tell(t *testing.T, caller, operation string, input fields) error {
	t.Helper()

	_, err := loading.ask(t, caller, operation, input)

	return err
}

func (loading *assembly) replace(t *testing.T, instance string, successor spec) (call string) {
	t.Helper()

	return loading.request(t, "", "Replace", fields{"instance": instance, "artifact": artifact(successor)})
}

func (loading *assembly) replacement(t *testing.T, call, want string) string {
	t.Helper()

	found, err := loading.outcome(t, call)
	test.Expect(t, err, want)

	return found.Replacement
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
