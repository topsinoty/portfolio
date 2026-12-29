package kernel_test

import (
	"slices"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/kernel"
)

type silent struct {
	*fake

	thread string
}

func (platform silent) Receive(domain, thread string) (values.Received, error) {
	if thread == platform.thread {
		return values.Received{}, values.Closed
	}

	return platform.fake.Receive(domain, thread)
}

func Test_f08_a_result_lost_after_the_handler_ran_is_unknown_and_its_provider_faulted(t *testing.T) {
	machine, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, machine, platform)
	called(platform, initial(machine, consumer), "echo")
	drain(machine, silent{fake: platform, thread: "e1:thread:6"})

	want := []string{`{"err":{"interrupted":{"outcome":"UNKNOWN"}}}`}

	if got := platform.answers(initial(machine, consumer)); !slices.Equal(got, want) {
		t.Fatal(got)
	}

	ended, err := current(machine).Wait(kernel.Loader, provider)
	test.Expect(t, err, "ok")

	if ended.End != values.Faulted {
		t.Fatal(ended)
	}
}

type stuck struct {
	*fake

	domain string
}

func (platform stuck) Discard(domain string) error {
	_ = platform.fake.Discard(domain)

	if domain == platform.domain {
		return values.Failed
	}

	return nil
}

func Test_k06_a_process_is_discarded_even_when_the_program_it_called_cannot_be(t *testing.T) {
	service, platform := serviced(t)
	caller, _ := asking(t, service, platform, values.Programs)
	program := started(t, service, platform)
	live := current(service.Kernel)
	service.Platform = stuck{fake: platform, domain: live.Processes[program].Domain}

	test.Expect(t, service.Kill(caller), "FAILED")
	ends(t, service, caller, program)

	if !slices.Contains(platform.discarded, live.Processes[caller].Domain) {
		t.Fatal(platform.discarded)
	}
}

func Test_b07_halt_discards_every_domain_even_when_one_cannot_be(t *testing.T) {
	service, platform := serviced(t)
	first := current(service.Kernel).Processes[spawn(t, service.Kernel, platform)].Domain
	second := current(service.Kernel).Processes[spawn(t, service.Kernel, platform)].Domain
	service.Platform = stuck{fake: platform, domain: first}

	test.Expect(t, service.Halt("e1"), "FAILED")

	if !slices.Equal(platform.discarded, []string{first, second}) {
		t.Fatal(platform.discarded)
	}
}
