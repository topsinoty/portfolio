package loader_test

import (
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"topsinoty.com/modules/boot/loader"
)

func borrowing(name, role string) spec {
	return spec{name: name, imports: []imported{{service: "A"}}, exports: []string{role}, threads: 3}
}

func Test_l07_s03_an_open_application_keeps_its_module_and_the_provider_it_requires(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	module := loading.stage(t, borrowing("app", "Application"))
	loading.stage(t, spec{name: "desk", exports: []string{"D"}, threads: 1})
	_, desk := loading.require(t, "D")
	window := loading.open(t, desk)

	provider, _ := loading.require(t, "A")
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "BUSY")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "BUSY")

	call := loading.replace(t, provider, successorSpec)
	loading.run(t)
	loading.applyChanges(t, 1)
	successor := loading.replacement(t, call, "ok")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": successor}), "BUSY")

	test.Expect(t, loading.tell(t, desk, "Cancel", fields{"process": window}), "ok")
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "ok")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": successor}), "ok")
}

func Test_l07_s03_a_running_program_keeps_its_module_and_the_provider_it_requires(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	module := loading.stage(t, borrowing("tool", "Program"))
	provider, _ := loading.require(t, "A")
	_, err := loading.kernel.Invoke(loader.ProgramsProvider, loader.Request{Service: programService, Operation: "Run", Payload: []byte(`{"program":"tool"}`)})
	test.Expect(t, err, "ok")

	_, err = loading.ServeRequests(0)
	test.Expect(t, err, "ok")
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "BUSY")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "BUSY")

	loading.run(t)
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "ok")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "ok")
}

func Test_l07_l08_a_replacement_that_waits_keeps_its_module_and_the_provider_it_requires(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, specA)
	provider, _ := loading.require(t, "A")
	loading.stage(t, spec{name: "b", exports: []string{"B"}, threads: 1})
	replaced, _ := loading.require(t, "B")
	successor := borrowing("b2", "B")
	module := loading.stage(t, successor)

	loading.replace(t, replaced, successor)
	test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "BUSY")
	test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "BUSY")
}

func Test_l07_l09_a_withdrawn_provider_keeps_what_it_requires_until_its_calls_have_drained(t *testing.T) {
	for _, replaced := range []bool{false, true} {
		loading := assembled(t)
		loading.stage(t, specA)
		module := loading.stage(t, borrowing("b", "B"))
		instance, process := loading.require(t, "B")
		provider, _ := loading.require(t, "A")
		loading.run(t)

		if replaced {
			loading.replace(t, instance, spec{name: "b2", exports: []string{"B"}, threads: 1})
			loading.run(t)
		}

		_, err := loading.kernel.Invoke(process, loader.Request{Service: "demo#B", Operation: "Call"})
		test.Expect(t, err, "ok")

		if replaced {
			loading.applyChanges(t, 1)
		} else {
			test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": instance}), "ok")
		}

		test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "BUSY")
		test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "BUSY")

		loading.run(t)
		test.Expect(t, loading.tell(t, "", "Unload", fields{"module": module}), "ok")
		test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": provider}), "ok")
	}
}
