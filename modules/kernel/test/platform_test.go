package kernel_test

import (
	"slices"
	"strconv"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/kernel/core"
)

type entered struct {
	domain  string
	thread  string
	entry   string
	payload string
}

type access struct {
	facility  string
	operation string
	payload   string
}

type fake struct {
	tick       uint64
	domains    int
	script     map[string][]core.Dispatched
	traps      map[string][]core.Received
	results    map[string]string
	silent     string
	severed    string
	stuck      string
	during     func(thread string)
	entries    []entered
	answered   map[string][]string
	dispatched []string
	accessed   []access
	discarded  []string
}

func scripted() *fake {
	return &fake{
		script:   map[string][]core.Dispatched{},
		traps:    map[string][]core.Received{},
		results:  map[string]string{},
		answered: map[string][]string{},
		during:   func(string) {},
	}
}

func (platform *fake) Now() (uint64, error) {
	return platform.tick, nil
}

func (platform *fake) Prepare(string, []byte) (string, error) {
	platform.domains++

	return "domain-" + strconv.Itoa(platform.domains), nil
}

func (platform *fake) Enter(domain, thread, entry string, payload []byte) error {
	if domain == platform.severed {
		return values.Closed
	}

	platform.entries = append(platform.entries, entered{
		domain:  domain,
		thread:  thread,
		entry:   entry,
		payload: string(payload),
	})

	return nil
}

func (platform *fake) Dispatch(_, thread string, _ uint64) (core.Dispatched, error) {
	platform.tick++
	platform.dispatched = append(platform.dispatched, thread)
	platform.during(thread)

	queued := platform.script[thread]

	if len(queued) == 0 {
		return core.Dispatched{Cause: core.Exit, Code: coded(0)}, nil
	}

	platform.script[thread] = queued[1:]

	return queued[0], nil
}

func (platform *fake) Trapped(_, thread string) (core.Received, error) {
	queued := platform.traps[thread]

	if len(queued) == 0 {
		return core.Received{}, values.Closed
	}

	platform.traps[thread] = queued[1:]

	return queued[0], nil
}

func (platform *fake) Answer(domain, thread string, outcome []byte) error {
	if domain == platform.severed {
		return values.Closed
	}

	platform.answered[thread] = append(platform.answered[thread], string(outcome))

	return nil
}

func (platform *fake) Result(_, thread string) ([]byte, error) {
	if thread == platform.silent {
		return nil, values.Closed
	}

	if result, found := platform.results[thread]; found {
		return []byte(result), nil
	}

	return []byte(`{"ok":null}`), nil
}

func (platform *fake) Access(facility, operation string, payload []byte) ([]byte, error) {
	platform.accessed = append(platform.accessed, access{
		facility:  facility,
		operation: operation,
		payload:   string(payload),
	})

	return []byte(`{"ok":{}}`), nil
}

func (platform *fake) Discard(domain string) error {
	platform.discarded = append(platform.discarded, domain)

	if domain == platform.stuck {
		return values.Failed
	}

	return nil
}

func (platform *fake) runs(thread string) int {
	runs := 0

	for _, found := range platform.dispatched {
		if found == thread {
			runs++
		}
	}

	return runs
}

func (platform *fake) entriesOf(thread string) []entered {
	var found []entered

	for _, entry := range platform.entries {
		if entry.thread == thread {
			found = append(found, entry)
		}
	}

	return found
}

func (platform *fake) trap(thread, alias, operation, payload string) {
	platform.script[thread] = append(platform.script[thread], core.Dispatched{Cause: core.Trap})
	platform.traps[thread] = append(platform.traps[thread], core.Received{
		Alias:     alias,
		Operation: operation,
		Payload:   []byte(payload),
	})
}

func coded(code int32) *int32 {
	return &code
}

func yielding(times int) []core.Dispatched {
	return slices.Repeat([]core.Dispatched{{Cause: core.Yield}}, times)
}
