package loader_test

import (
	"errors"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/loader"
)

type stubborn struct {
	loader.Kernel
	refusals int
}

func (kernel *stubborn) Kill(process string) error {
	if kernel.refusals > 0 {
		kernel.refusals--

		return values.Busy
	}

	return kernel.Kernel.Kill(process)
}

func (kernel *stubborn) Wait(process string) (loader.Ended, error) {
	if kernel.refusals > 0 {
		return loader.Ended{}, values.Busy
	}

	return kernel.Kernel.Wait(process)
}

func refusing(t *testing.T) (*assembly, *stubborn) {
	t.Helper()

	loading := assembled(t)
	kernel := &stubborn{Kernel: loading.kernel}
	loading.Loader = loader.New("e1", loading.staging, approving(), kernel, loading.kernel, adapters.Encoding{})

	return loading, kernel
}

func Test_l08_a_refused_cleanup_still_answers_every_replacement_and_keeps_the_previous_choice(t *testing.T) {
	loading, kernel := refusing(t)
	loading.stage(t, specA)
	loading.stage(t, spec{name: "b", exports: []string{"B"}, threads: 1})
	loading.require(t, "A")
	loading.require(t, "B")

	instance, _ := loading.require(t, "A")
	first := loading.replace(t, instance, successorSpec)
	instance, _ = loading.require(t, "B")
	second := loading.replace(t, instance, spec{name: "b2", exports: []string{"B"}, threads: 1})

	kernel.refusals = 1
	_, err := loading.ApplyProcessChanges(transition + 1)
	test.Expect(t, err, "BUSY")

	loading.replacement(t, first, "TIMEOUT")
	loading.replacement(t, second, "TIMEOUT")

	for _, service := range []string{"A", "B"} {
		_, err := loading.staging.Offered(contract(service).Service)
		test.Expect(t, err, "ok")

		instance, _ := loading.require(t, service)
		test.Expect(t, loading.tell(t, "", "Deactivate", fields{"instance": instance}), "ok")
		_, err = loading.Require(contract(service))
		test.Expect(t, err, "CONFLICT")
	}
}

func Test_s05_d01_a_refused_cleanup_still_reports_every_finished_program_once(t *testing.T) {
	loading, kernel := refusing(t)
	_, app := windowed(t, loading)

	loading.launch(t, app)
	loading.launch(t, app)
	loading.run(t)

	kernel.refusals = 2

	if _, err := loading.ApplyProcessChanges(1); !errors.Is(err, values.Busy) {
		t.Fatal(err)
	}

	for range 2 {
		if finishes := loading.finishes(); len(finishes) != 2 {
			t.Fatal(finishes)
		}

		loading.applyChanges(t, 1)
	}

	if alive := loading.kernel.Inventory().Alive; alive != 2 {
		t.Fatal("a refused stop was not repeated", alive)
	}
}

func Test_l03_l04_an_optional_import_that_failed_does_not_hide_why_a_later_one_fails(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, spec{
		name:    "d",
		imports: []imported{{service: "F"}},
		exports: []string{"D"},
		threads: 1,
	})
	loading.stage(t, spec{
		name:    "b",
		imports: []imported{{service: "D", optional: true}, {service: "C"}},
		exports: []string{"B"},
		threads: 1,
	})
	loading.stage(t, spec{
		name:    "c",
		imports: []imported{{service: "D"}},
		exports: []string{"C"},
		threads: 1,
	})

	_, err := loading.Require(contract("B"))
	test.Expect(t, err, "MISSING")
}
