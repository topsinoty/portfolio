package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"strconv"
	"testing"
)

type transfer struct {
	thread  string
	entry   string
	payload []byte
}

type access struct {
	facility  string
	operation string
	payload   []byte
}

type fake struct {
	domains    int
	discarded  []string
	script     map[string][]values.Dispatched
	traps      map[string][]values.Received
	transfers  []transfer
	results    map[string][]byte
	dispatched []string
	accessed   []access
}

func scripted() *fake {
	return &fake{script: map[string][]values.Dispatched{}, traps: map[string][]values.Received{}, results: map[string][]byte{}}
}

func coded(code int32) *int32 {
	return &code
}

func (platform *fake) Prepare(string, []byte) (string, values.Failure) {
	platform.domains++
	return "domain-" + strconv.Itoa(platform.domains), values.Failure{}
}

func (platform *fake) Dispatch(_, thread string, _ uint64) (values.Dispatched, values.Failure) {
	platform.dispatched = append(platform.dispatched, thread)
	queued := platform.script[thread]
	if len(queued) == 0 {
		return values.Dispatched{Cause: values.Exit, Code: coded(0)}, values.Failure{}
	}
	platform.script[thread] = queued[1:]
	return queued[0], values.Failure{}
}

func (platform *fake) Receive(_, thread string) (values.Received, values.Failure) {
	if queued := platform.traps[thread]; len(queued) > 0 {
		platform.traps[thread] = queued[1:]
		return queued[0], values.Failure{}
	}
	if result, found := platform.results[thread]; found {
		return values.Received{Payload: result}, values.Failure{}
	}
	return values.Received{Payload: []byte(`{"ok":null}`)}, values.Failure{}
}

func (platform *fake) Transfer(_, thread, entry string, payload []byte) values.Failure {
	platform.transfers = append(platform.transfers, transfer{thread: thread, entry: entry, payload: payload})
	return values.Failure{}
}

func (platform *fake) Interrupt(string) values.Failure {
	return values.Failure{}
}

func (platform *fake) Discard(domain string) values.Failure {
	platform.discarded = append(platform.discarded, domain)
	return values.Failure{}
}

func (platform *fake) Now() (uint64, values.Failure) {
	return 0, values.Failure{}
}

func (platform *fake) Access(facility, operation string, payload []byte) ([]byte, values.Failure) {
	platform.accessed = append(platform.accessed, access{facility: facility, operation: operation, payload: payload})
	return []byte(`{"ok":{}}`), values.Failure{}
}

func (platform *fake) answers(thread string) []string {
	var found []string
	for _, sent := range platform.transfers {
		if sent.thread == thread && sent.entry == "" {
			found = append(found, string(sent.payload))
		}
	}
	return found
}

func limits() values.Limits {
	return values.Limits{MemoryBytes: 1000, Threads: 3, OutstandingCalls: 2}
}

func booted(t *testing.T) *Kernel {
	t.Helper()
	capacity := values.Capacity{Limits: limits(), MemoryBytes: 1500, Threads: 8, OutstandingCalls: 8, Leases: 16, ControlThreads: 1, Queue: 2, MaxPayloadBytes: 64, Budget: 50}
	var kernel Kernel
	if failure := kernel.Initialize(Controller, "e1", "policy", capacity); failure.Failed {
		t.Fatal(reason(failure))
	}
	return &kernel
}

func needs() []values.Need {
	return []values.Need{{Target: "demo#Echo", Action: "Say"}, {Target: "demo#Echo", Action: "Shout"}, {Target: "demo#Screen", Action: "Show"}}
}

func (kernel *Kernel) current() *Epoch {
	return &kernel.epoch
}

func spawn(t *testing.T, kernel *Kernel, platform Platform) string {
	t.Helper()
	staged := values.Staged{Module: "module", Profile: "browser-component", Image: []byte("image"), Limits: limits(), Needs: needs()}
	expect(t, kernel.current().Stage(Loader, staged), "ok")
	process, failure := kernel.current().Spawn(Loader, staged.Module, platform)
	if failure.Failed {
		t.Fatal(reason(failure))
	}
	return process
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

func echo() values.Contract {
	return values.Contract{Service: "demo#Echo", Version: "1", Pin: "sha256:0"}
}

func linked(t *testing.T, kernel *Kernel, platform Platform) (string, string, string) {
	t.Helper()
	consumer, provider := spawn(t, kernel, platform), spawn(t, kernel, platform)
	grant, _ := kernel.current().Grant(Loader, values.Right{Subject: consumer, Target: "demo#Echo", Action: "Say"})
	expect(t, kernel.current().Link(Loader, consumer, provider, "echo", echo()), "ok")
	for _, process := range []string{consumer, provider} {
		expect(t, kernel.current().Resume(Loader, process), "ok")
	}
	return consumer, provider, grant
}

func expect(t *testing.T, failure values.Failure, want string) {
	t.Helper()
	if got := reason(failure); got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func drain(kernel *Kernel, platform Platform) {
	for {
		turn, failure := kernel.current().Turn(platform)
		if failure.Failed || turn.Idle {
			return
		}
	}
}

func (kernel *Kernel) initial(process string) string {
	return kernel.current().Processes[process].Threads[0]
}
