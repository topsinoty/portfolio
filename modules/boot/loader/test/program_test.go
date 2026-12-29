package loader_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

var shell = spec{
	name:    "shell",
	imports: []imported{{service: "Program"}},
	exports: []string{"B"},
	needs:   []values.Need{{Target: programService, Action: "Run"}},
	threads: 4,
}

func (loading *assembly) call(t *testing.T, caller, program string) {
	t.Helper()

	test.Expect(t, loading.kernel.Ask(caller, loader.Request{
		Service:   programService,
		Operation: "Run",
		Payload:   []byte(`{"arguments":["","x",""],"program":"` + program + `"}`),
	}), "ok")

	served, err := loading.ServeRequests(0)
	test.Expect(t, err, "ok")

	if !served {
		t.Fatal("the loader was not asked")
	}
}

func Test_s05_each_program_invocation_runs_in_a_process_of_its_own_that_ends_with_its_call(t *testing.T) {
	loading := assembled(t)
	loading.result = "malformed"
	program := loading.stage(t, spec{name: "program", exports: []string{"Program"}, threads: 2})
	loading.stage(t, shell)
	_, consumer := loading.require(t, "B")

	for range 2 {
		loading.call(t, consumer, "program")
	}

	if _, waiting, _ := loading.kernel.Receive(); waiting || len(loading.TakeReports()) > 0 {
		t.Fatal("asked again")
	}

	if alive := loading.kernel.Alive(program); len(alive) != 2 {
		t.Fatal(alive)
	}

	for _, entered := range loading.kernel.Entered {
		if entered.Payload != `{"arguments":["","x",""],"program":"program"}` {
			t.Fatal(entered)
		}
	}

	_, err := loading.Require(contract("Program"))
	test.Expect(t, err, "ok")

	if alive := loading.kernel.Alive(program); len(alive) != 3 {
		t.Fatal("a called program was published", alive)
	}

	loading.run(t)
	loading.applyChanges(t, 1)

	reports := loading.TakeReports()

	if len(reports) != 2 || reports[0].Module != program || !reports[0].Faulted || !reports[1].Faulted {
		t.Fatal(reports)
	}

	if loading.applyChanges(t, 1) || len(loading.TakeReports()) > 0 {
		t.Fatal("reported again")
	}

	if alive := loading.kernel.Alive(program); len(alive) != 1 {
		t.Fatal(alive)
	}
}

func Test_s05_d05_a_called_program_is_reported_only_when_it_ended_before_it_answered(t *testing.T) {
	for _, answered := range []bool{true, false} {
		loading := assembled(t)
		loading.holding = !answered
		loading.stage(t, spec{name: "program", exports: []string{"Program"}, threads: 2})
		loading.stage(t, shell)
		_, consumer := loading.require(t, "B")
		loading.call(t, consumer, "program")
		loading.run(t)
		test.Expect(t, loading.kernel.Kill(consumer), "ok")
		loading.applyChanges(t, 1)

		if reports := loading.TakeReports(); (len(reports) == 0) != answered || !answered && reports[0].Faulted {
			t.Fatal(answered, reports)
		}
	}
}

func Test_s05_a_name_no_program_or_several_programs_carry_is_refused_without_a_process(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, spec{name: "twin", exports: []string{"Program"}, threads: 2})
	loading.stage(t, spec{name: "twin", exports: []string{"Program", "C"}, threads: 2})
	loading.stage(t, spec{name: "service", exports: []string{"D"}, threads: 2})
	loading.stage(t, shell)
	_, consumer := loading.require(t, "B")

	for name, want := range map[string]string{"absent": "MISSING", "service": "MISSING", "twin": "CONFLICT", "": "MISSING"} {
		spawned := len(loading.kernel.Spawned)
		loading.kernel.Answers = nil
		loading.call(t, consumer, name)

		refused := `{"err":{"rejected":{"reason":"` + want + `"}}}`

		if len(loading.kernel.Spawned) != spawned || !slices.Equal(loading.kernel.Answers, []string{refused}) {
			t.Fatal(name, loading.kernel.Spawned, loading.kernel.Answers)
		}
	}
}

func Test_s05_other_exports_of_a_program_keep_their_shared_process(t *testing.T) {
	loading := assembled(t)
	loading.stage(t, spec{name: "both", exports: []string{"Program", "B"}, threads: 2})
	loading.stage(t, spec{
		name:    "consumer",
		imports: []imported{{service: "B"}},
		exports: []string{"C"},
		needs:   []values.Need{{Target: "demo#B", Action: "Call"}},
		threads: 4,
	})

	_, caller := loading.require(t, "C")
	_, shared := loading.require(t, "B")
	test.Expect(t, loading.kernel.Ask(caller, loader.Request{Service: "demo#B", Operation: "Call"}), "ok")

	if _, waiting, _ := loading.kernel.Receive(); waiting {
		t.Fatal("asked the loader")
	}

	if entered := loading.kernel.Entered; len(entered) != 1 || entered[0].Process != shared {
		t.Fatal(entered)
	}
}

func (loading *assembly) finishes() []string {
	var payloads []string

	for _, entered := range loading.kernel.Entered {
		if entered.Operation == "Finish" {
			payloads = append(payloads, entered.Payload)
		}
	}

	return payloads
}
