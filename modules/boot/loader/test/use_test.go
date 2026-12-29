package loader_test

import (
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func borrowing(name, role string) spec {
	return spec{name: name, imports: []imported{{service: "A"}}, exports: []string{role}, threads: 3}
}

func loaded(t *testing.T, loading *loader.Loader, described spec) string {
	t.Helper()

	module, err := loading.Load(artifact(described))
	test.Expect(t, err, "ok")

	return module
}

func Test_l07_s03_an_open_application_keeps_its_module_and_the_provider_it_requires(t *testing.T) {
	loading, booted, platform := assembled(t)
	stage(t, loading, single)
	module := loaded(t, loading, borrowing("app", "Application"))
	window, err := loading.Open("", "app")
	test.Expect(t, err, "ok")

	provider, _ := loading.Require(contract("A"))
	test.Expect(t, loading.Unload(module), "BUSY")
	test.Expect(t, loading.Deactivate(provider), "BUSY")

	test.Expect(t, loading.Replace(provider, artifact(successorSpec), "", 100), "ok")
	run(booted, platform)

	settled, err := loading.Settle(1)
	test.Expect(t, err, "ok")
	test.Expect(t, loading.Deactivate(settled[0].Replacement), "BUSY")

	test.Expect(t, loading.Cancel("", window), "ok")
	test.Expect(t, loading.Unload(module), "ok")
	test.Expect(t, loading.Deactivate(settled[0].Replacement), "ok")
}

func Test_l07_s03_a_running_program_keeps_its_module_and_the_provider_it_requires(t *testing.T) {
	loading, booted, platform := assembled(t)
	stage(t, loading, single)
	module := loaded(t, loading, borrowing("tool", "Program"))
	provider, _ := loading.Require(contract("A"))
	service := system(booted, platform)

	_, err := service.Invoke(values.Programs, values.Request{Service: loader.Program, Operation: "Run"})
	test.Expect(t, err, "ok")

	asked, _, _ := service.Receive()
	test.Expect(t, loading.Run(asked.Call, "tool"), "ok")
	test.Expect(t, loading.Unload(module), "BUSY")
	test.Expect(t, loading.Deactivate(provider), "BUSY")

	run(booted, platform)
	test.Expect(t, loading.Unload(module), "ok")
	test.Expect(t, loading.Deactivate(provider), "ok")
}

func Test_l07_l08_a_replacement_that_waits_keeps_its_module_and_the_provider_it_requires(t *testing.T) {
	loading, _, _ := assembled(t)
	stage(t, loading, single)
	provider, _ := loading.Require(contract("A"))
	stage(t, loading, spec{name: "b", exports: []string{"B"}, threads: 1})
	replaced, _ := loading.Require(contract("B"))
	successor := borrowing("b2", "B")
	module := loaded(t, loading, successor)

	test.Expect(t, loading.Replace(replaced, artifact(successor), "", 100), "ok")
	test.Expect(t, loading.Unload(module), "BUSY")
	test.Expect(t, loading.Deactivate(provider), "BUSY")
}

func Test_l07_l09_a_withdrawn_provider_keeps_what_it_requires_until_its_calls_have_drained(t *testing.T) {
	for _, replaced := range []bool{false, true} {
		loading, booted, platform := assembled(t)
		platform.outcome = `{"ok":{}}`
		stage(t, loading, single)
		module := loaded(t, loading, borrowing("b", "B"))
		instance, _ := loading.Require(contract("B"))
		provider, _ := loading.Require(contract("A"))
		process, _ := loading.Locate(instance)
		run(booted, platform)

		if replaced {
			successor := spec{name: "b2", exports: []string{"B"}, threads: 1}
			test.Expect(t, loading.Replace(instance, artifact(successor), "", 100), "ok")
			run(booted, platform)
		}

		_, err := system(booted, platform).Invoke(process, values.Request{Service: "demo#B", Operation: "Call"})
		test.Expect(t, err, "ok")

		if replaced {
			_, err = loading.Settle(1)
			test.Expect(t, err, "ok")
		} else {
			test.Expect(t, loading.Deactivate(instance), "ok")
		}

		test.Expect(t, loading.Unload(module), "BUSY")
		test.Expect(t, loading.Deactivate(provider), "BUSY")

		run(booted, platform)
		test.Expect(t, loading.Unload(module), "ok")
		test.Expect(t, loading.Deactivate(provider), "ok")
	}
}
