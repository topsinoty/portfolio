package loader_test

import (
	"errors"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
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

func (kernel *stubborn) Wait(string) (values.Ended, error) {
	return values.Ended{}, values.Busy
}

func Test_l08_a_refused_cleanup_still_answers_every_replacement_and_keeps_the_previous_choice(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	stage(t, loading, single)
	stage(t, loading, spec{name: "b", exports: []string{"B"}, threads: 1})

	service := system(booted, platform)
	successors := map[string]spec{
		"A": successorSpec,
		"B": {name: "b2", exports: []string{"B"}, threads: 1},
	}

	for role, successor := range successors {
		instance, err := loading.Require(contract(role), service)
		test.Expect(t, err, "ok")
		test.Expect(t, loading.Replace(instance, artifact(successor), role, 10, service), "ok")
	}

	settled, err := loading.Settle(11, &stubborn{Kernel: service, refusals: 1})
	test.Expect(t, err, "BUSY")

	if len(settled) != 2 || len(loading.Replacing) > 0 || len(loading.Choices) > 0 {
		t.Fatal(settled, loading.Replacing, loading.Choices)
	}

	for _, found := range settled {
		test.Expect(t, found.Err, "TIMEOUT")
	}
}

func Test_s05_d01_a_refused_cleanup_still_reports_every_finished_program_once(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	stage(t, loading, spec{name: "program", exports: []string{"Program"}, threads: 2})

	service := system(booted, platform)

	for range 2 {
		_, err := loading.Launch([]byte(`{"arguments":[],"program":"program"}`), service)
		test.Expect(t, err, "ok")
	}

	run(booted, platform)

	finished, err := loading.Finished(&stubborn{Kernel: service, refusals: 2})

	if !errors.Is(err, values.Busy) || len(finished) != 2 || len(finished[0].Outcome) == 0 || len(loading.Launches) > 0 {
		t.Fatal(err, finished, loading.Launches)
	}
}

func Test_l03_l04_an_optional_import_that_failed_does_not_hide_why_a_later_one_fails(t *testing.T) {
	loading, booted, platform := fresh(), epoch(t), &fake{}
	stage(t, loading, spec{
		name:    "d",
		imports: []imported{{service: "F"}},
		exports: []string{"D"},
		threads: 1,
	})
	stage(t, loading, spec{
		name:    "b",
		imports: []imported{{service: "D", optional: true}, {service: "C"}},
		exports: []string{"B"},
		threads: 1,
	})
	stage(t, loading, spec{
		name:    "c",
		imports: []imported{{service: "D"}},
		exports: []string{"C"},
		threads: 1,
	})

	_, err := loading.Require(contract("B"), system(booted, platform))
	test.Expect(t, err, "MISSING")
}
