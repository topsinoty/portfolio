package kernel_test

import (
	"slices"
	"strconv"
	"testing"

	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/adapters"
	"topsinoty.com/modules/kernel/core"
)

const (
	kernelService  = "os.kernel#Kernel"
	processService = "os.process#Process"

	busy      = `{"err":{"rejected":{"reason":"BUSY"}}}`
	closed    = `{"err":{"rejected":{"reason":"CLOSED"}}}`
	conflict  = `{"err":{"rejected":{"reason":"CONFLICT"}}}`
	denied    = `{"err":{"rejected":{"reason":"DENIED"}}}`
	exhausted = `{"err":{"rejected":{"reason":"EXHAUSTED"}}}`
	failed    = `{"err":{"interrupted":{"outcome":"FAILED"}}}`
	missing   = `{"err":{"rejected":{"reason":"MISSING"}}}`
	unknown   = `{"err":{"interrupted":{"outcome":"UNKNOWN"}}}`
	done      = `{"ok":null}`
)

var privileged = map[string][]string{
	processService: {
		"Spawn", "ForkThread", "Resume", "Suspend", "Yield", "Wait", "Inspect", "Kill", "Origin",
	},
	kernelService: {
		"Initialize", "Reserve", "Release", "Grant", "Revoke", "Link", "Unlink", "Retarget", "Stage",
		"Invoke", "Take", "Abandon", "Receive", "Answer", "Forward", "Run", "Halt",
	},
}

type machine struct {
	*core.Epoch

	t        *testing.T
	kernel   *core.Kernel
	platform *fake
}

type started struct {
	id     string
	thread string
	domain string
}

func limits() values.Limits {
	return values.Limits{MemoryBytes: 1000, Threads: 3, OutstandingCalls: 2}
}

func capacity() values.Capacity {
	return values.Capacity{
		Limits:           limits(),
		MemoryBytes:      1500,
		Threads:          8,
		OutstandingCalls: 8,
		Leases:           16,
		ControlThreads:   1,
		Queue:            2,
		MaxPayloadBytes:  256,
		Budget:           50,
	}
}

func booted(t *testing.T) *machine {
	t.Helper()

	return bootedWith(t, capacity())
}

func bootedWith(t *testing.T, capacity values.Capacity) *machine {
	t.Helper()

	platform := scripted()
	kernel := core.New(platform, adapters.Requests{})
	test.Expect(t, kernel.Initialize("e1", capacity), "ok")
	epoch, err := kernel.LiveEpoch()
	test.Expect(t, err, "ok")

	needs := []values.Need{
		{Target: "demo#Echo", Action: "Say"},
		{Target: "demo#Echo", Action: "Shout"},
		{Target: "demo#Screen", Action: "Show"},
	}

	for service, operations := range privileged {
		for _, operation := range operations {
			needs = append(needs, values.Need{Target: service, Action: operation})
		}
	}

	epoch.Stage(values.Staged{
		Module:  "module",
		Profile: "browser-component",
		Image:   []byte("image"),
		Limits:  limits(),
		Needs:   needs,
		Roles:   []string{"demo"},
	})

	return &machine{Epoch: epoch, t: t, kernel: kernel, platform: platform}
}

func (machine *machine) expect(err error, want string) {
	machine.t.Helper()
	test.Expect(machine.t, err, want)
}

func (machine *machine) same(got, want []string) {
	machine.t.Helper()

	if !slices.Equal(got, want) {
		machine.t.Fatal(got, want)
	}
}

func (machine *machine) spawn() started {
	machine.t.Helper()
	process, thread, err := machine.Spawn("module")
	machine.expect(err, "ok")

	return started{
		id:     process,
		thread: thread,
		domain: "domain-" + strconv.Itoa(machine.platform.domains),
	}
}

func (machine *machine) running() started {
	machine.t.Helper()
	process := machine.spawn()
	machine.expect(machine.Resume(process.id), "ok")

	return process
}

func (machine *machine) serving() started {
	machine.t.Helper()
	process := machine.running()
	machine.drain()

	return process
}

func (machine *machine) grant(subject started, service, operation string) string {
	machine.t.Helper()
	grant, err := machine.Grant(values.Right{Subject: subject.id, Target: service, Action: operation})
	machine.expect(err, "ok")

	return grant
}

func (machine *machine) link(consumer started, provider, alias, service string) {
	machine.t.Helper()
	contract := values.Contract{Service: service, Version: "1", Pin: "sha256:0"}
	machine.expect(machine.Link(consumer.id, provider, alias, contract), "ok")
}

func (machine *machine) linked() (consumer, provider started, grant string) {
	machine.t.Helper()
	consumer = machine.running()
	provider = machine.running()
	grant = machine.grant(consumer, "demo#Echo", "Say")
	machine.link(consumer, provider.id, "echo", "demo#Echo")

	return consumer, provider, grant
}

func (machine *machine) asking(provider string) started {
	machine.t.Helper()
	caller := machine.running()
	machine.grant(caller, "demo#Echo", "Say")
	machine.link(caller, provider, "echo", "demo#Echo")
	machine.platform.trap(caller.thread, "echo", "Say", "{}")

	return caller
}

func (machine *machine) program() (program started, handler string) {
	machine.t.Helper()
	_, err := machine.Run(50)
	machine.expect(err, "ok")
	asked, waiting := machine.Receive()

	if !waiting {
		machine.t.Fatal("no call waits for the loader")
	}

	program = machine.running()
	machine.grant(program, "demo#Echo", "Say")
	machine.link(program, values.Programs, "echo", "demo#Echo")
	machine.expect(machine.Forward(asked.Call, program.id), "ok")

	return program, machine.lastEntered()
}

func (machine *machine) lastEntered() string {
	return machine.platform.entries[len(machine.platform.entries)-1].thread
}

func (machine *machine) invoke(provider started, payload string) (call, handler string) {
	machine.t.Helper()
	call, err := machine.Invoke(provider.id, values.Request{
		Service:   "demo#Echo",
		Operation: "Say",
		Payload:   []byte(payload),
	})
	machine.expect(err, "ok")

	return call, machine.lastEntered()
}

func (machine *machine) ask(process started, alias, operation, payload string) string {
	machine.t.Helper()
	thread, err := machine.ForkThread(process.id, "ask")
	machine.expect(err, "ok")
	machine.platform.trap(thread, alias, operation, payload)
	machine.drain()

	answers := machine.platform.answered[thread]

	if len(answers) != 1 {
		machine.t.Fatal(operation, answers)
	}

	return answers[0]
}

func (machine *machine) step() {
	machine.t.Helper()
	_, err := machine.Run(1)
	machine.expect(err, "ok")
}

func (machine *machine) drain() {
	for before := -1; before < len(machine.platform.dispatched); {
		before = len(machine.platform.dispatched)

		if _, err := machine.Run(1); err != nil {
			return
		}
	}
}

func (machine *machine) stepUntil(reached func() bool) {
	machine.t.Helper()

	for range 200 {
		if reached() {
			return
		}

		machine.step()
	}

	machine.t.Fatal("never reached", machine.platform.dispatched)
}

func (machine *machine) stepUntilEntered(thread string) {
	machine.t.Helper()
	machine.stepUntil(func() bool { return machine.platform.runs(thread) > 0 })
}

func (machine *machine) ends(end values.End, processes ...started) {
	machine.t.Helper()

	for _, process := range processes {
		ended, err := machine.Wait(process.id)
		machine.expect(err, "ok")

		if ended.End != end || ended.Code != nil {
			machine.t.Fatal(process, ended)
		}
	}
}

func (machine *machine) state(target string) values.State {
	machine.t.Helper()
	state, err := machine.Inspect(target)
	machine.expect(err, "ok")

	return state
}
