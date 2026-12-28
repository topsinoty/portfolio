package kernel

import "topsinoty.com/modules/contracts/values"

import (
	"slices"
	"strconv"
	"testing"
)

func say(t *testing.T, handler values.Dispatched, result string) ([]string, *values.Ended) {
	t.Helper()
	kernel, platform := booted(t), scripted()
	consumer, provider, _ := linked(t, kernel, platform)
	initial := kernel.initial(consumer)
	platform.script[initial] = []values.Dispatched{{Cause: values.Trap}}
	platform.traps[initial] = []values.Received{{Alias: "echo", Operation: "Say", Payload: []byte("{}")}}
	platform.script["e1:thread:6"] = []values.Dispatched{handler}
	platform.results["e1:thread:6"] = []byte(result)
	drain(kernel, platform)
	ended, _ := kernel.current().Wait(Loader, provider)
	return platform.answers(initial), ended
}

func Test_q05_f08_a_modeled_error_malformed_output_and_provider_death_are_three_single_outcomes(t *testing.T) {
	modeled := `{"err":{"rejected":{"reason":"DENIED"}}}`
	if received, ended := say(t, values.Dispatched{Cause: values.Exit, Code: coded(0)}, modeled); !slices.Equal(received, []string{modeled}) || ended != nil {
		t.Fatal(received, ended)
	}
	cases := []struct {
		handler values.Dispatched
		result  string
		want    string
	}{
		{values.Dispatched{Cause: values.Exit, Code: coded(0)}, `{"result":1}`, `{"err":{"interrupted":{"outcome":"FAILED"}}}`},
		{values.Dispatched{Cause: values.Fault}, "", `{"err":{"interrupted":{"outcome":"UNKNOWN"}}}`},
	}
	for _, found := range cases {
		received, ended := say(t, found.handler, found.result)
		if !slices.Equal(received, []string{found.want}) || ended == nil || ended.End != values.Faulted || ended.Code != nil {
			t.Fatal(received, ended)
		}
	}
}

func Test_k03_a_suspended_thread_is_never_dispatched_while_a_ready_peer_runs(t *testing.T) {
	kernel, platform := booted(t), scripted()
	held, peer := spawn(t, kernel, platform), spawn(t, kernel, platform)
	heldThread, peerThread := kernel.initial(held), kernel.initial(peer)
	platform.script[peerThread] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}, {Cause: values.Yield}}
	expect(t, kernel.current().Resume(Loader, peer), "ok")
	drain(kernel, platform)
	if slices.Contains(platform.dispatched, heldThread) || count(platform.dispatched, peerThread) != 4 {
		t.Fatal(platform.dispatched)
	}
	expect(t, kernel.current().Kill(Caller{Process: held}, peer, platform), "DENIED")
}

func count(dispatched []string, thread string) int {
	runs := 0
	for _, found := range dispatched {
		if found == thread {
			runs++
		}
	}
	return runs
}

func ready(t *testing.T, kernel *Kernel, platform Platform) string {
	t.Helper()
	process := spawn(t, kernel, platform)
	expect(t, kernel.current().Resume(Loader, process), "ok")
	drain(kernel, platform)
	return process
}

func invoke(kernel *Kernel, platform Platform, provider string, payload string) (string, string) {
	request := values.Request{Service: "demo#Echo", Operation: "Say", Payload: []byte(payload)}
	call, _ := kernel.current().Invoke(Controller, provider, request, platform)
	if record, found := kernel.current().Calls[call]; found {
		return call, record.Handler
	}
	return call, ""
}

func Test_q02_each_call_is_delivered_once_in_order_and_gets_only_its_own_result(t *testing.T) {
	kernel, platform := booted(t), scripted()
	slow, fast := ready(t, kernel, platform), ready(t, kernel, platform)
	first, firstHandler := invoke(kernel, platform, slow, `{"n":1}`)
	second, secondHandler := invoke(kernel, platform, fast, `{"n":2}`)
	queued, queuedHandler := invoke(kernel, platform, slow, `{"n":3}`)
	platform.script[firstHandler] = []values.Dispatched{{Cause: values.Yield}, {Cause: values.Yield}}
	for index, handler := range []string{firstHandler, secondHandler, queuedHandler} {
		platform.results[handler] = []byte(`{"ok":{"n":` + strconv.Itoa(index+1) + `}}`)
	}
	drain(kernel, platform)
	lastAt := func(thread string) int {
		last := -1
		for index, found := range platform.dispatched {
			if found == thread {
				last = index
			}
		}
		return last
	}
	if lastAt(secondHandler) >= lastAt(firstHandler) || lastAt(firstHandler) >= slices.Index(platform.dispatched, queuedHandler) {
		t.Fatal(platform.dispatched)
	}
	for _, handler := range []string{firstHandler, secondHandler, queuedHandler} {
		entered := 0
		for _, sent := range platform.transfers {
			if sent.thread == handler && sent.entry != "" {
				entered++
			}
		}
		if entered != 1 {
			t.Fatal(handler, entered)
		}
	}
	for index, call := range []string{second, first, queued} {
		result, found := kernel.current().Take(call)
		want := []string{`{"ok":{"n":2}}`, `{"ok":{"n":1}}`, `{"ok":{"n":3}}`}[index]
		if !found || string(result) != want {
			t.Fatal(call, string(result))
		}
		if _, again := kernel.current().Take(call); again {
			t.Fatal(call)
		}
	}
}
