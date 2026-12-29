package standin

import (
	"encoding/json"
	"slices"
	"strings"

	"topsinoty.com/modules/contracts/values"
)

type link struct {
	service  string
	provider string
}

type process struct {
	id        string
	module    string
	threads   int
	suspended bool
	blocked   bool
	retiring  bool
	rights    []values.Right
	links     []*link
	queue     []*call
	end       *values.Ended
}

func (found *process) thread() string { return found.id + "-initial" }

func (found *process) starting() bool { return len(found.queue) > 0 && found.queue[0].initial }

func (found *process) busyThreads() int {
	if found.starting() {
		return len(found.queue)
	}

	return len(found.queue) + 1
}

func (found *process) eligible() bool {
	return found.end == nil && !found.suspended && !found.blocked && len(found.queue) > 0
}

func (found *process) drained() bool {
	return found.end == nil && found.retiring && !slices.ContainsFunc(found.queue, func(waiting *call) bool {
		return !waiting.initial && !waiting.abandoned
	})
}

func (found *process) drop(finished *call) {
	found.queue = slices.DeleteFunc(found.queue, func(other *call) bool { return other == finished })
}

func (kernel *Kernel) Run(budget uint64) (bool, error) {
	now, _ := kernel.Now()

	for deadline := now + budget; now < deadline && len(kernel.inbox) == 0; now, _ = kernel.Now() {
		for _, found := range kernel.processes {
			if found.drained() {
				if err := kernel.stop(found, values.Killed); err != nil {
					return false, err
				}
			}
		}

		next := slices.IndexFunc(kernel.processes, (*process).eligible)

		if next < 0 {
			return false, nil
		}

		picked := kernel.processes[next]
		kernel.processes = append(slices.Delete(kernel.processes, next, next+1), picked)

		if err := kernel.step(picked); err != nil {
			return false, err
		}
	}

	return len(kernel.inbox) > 0 || slices.ContainsFunc(kernel.processes, (*process).eligible), nil
}

func (kernel *Kernel) step(running *process) error {
	current := running.queue[0]
	current.delivered = true

	if len(current.steps) == 0 {
		return kernel.finish(running, current)
	}

	step := current.steps[0]
	asked, payload, asks := strings.Cut(step, ":")

	switch {
	case step == "crash":
		return kernel.stop(running, values.Faulted)

	case asks:
		at := strings.LastIndex(asked, ".")
		current.steps = current.steps[1:]
		running.blocked = true

		kernel.ask(running, values.Request{
			Service:   asked[:at],
			Operation: asked[at+1:],
			Payload:   []byte(strings.ReplaceAll(payload, "$thread", running.thread())),
		})

	case slices.Contains(kernel.Released, step):
		current.steps = current.steps[1:]
	}

	return nil
}

func (kernel *Kernel) finish(running *process, finished *call) error {
	running.drop(finished)

	if finished.initial {
		return nil
	}

	if _, isOutcome, _ := values.Parse([]byte(finished.result)); !isOutcome {
		kernel.reply(finished, values.Encoded(values.Failed))

		return kernel.stop(running, values.Faulted)
	}

	kernel.reply(finished, []byte(finished.result))

	if finished.forwarded {
		return kernel.stop(running, values.Exited)
	}

	return nil
}

func (kernel *Kernel) ask(caller *process, request values.Request) {
	provider, linked := caller.provider(request.Service)

	held := slices.ContainsFunc(caller.rights, func(right values.Right) bool {
		return right.Target == request.Service && right.Action == request.Operation
	})

	switch {
	case !linked || !held:
		kernel.wake(caller, values.Encoded(values.Denied))

	case provider == values.AbsentProvider:
		kernel.wake(caller, values.Encoded(values.Missing))

	case provider == values.PlatformProvider:
		kernel.wake(caller, []byte(`{"ok":{}}`))

	case provider == values.KernelProvider:
		kernel.wake(caller, kernel.serve(request))

	default:
		made := &call{id: kernel.fresh("call"), caller: caller, provider: provider, request: request}

		if err := kernel.admit(made); err != nil {
			kernel.wake(caller, values.Encoded(err))
		}
	}
}

func (kernel *Kernel) serve(request values.Request) []byte {
	var given struct{ Process, Target string }

	_ = json.Unmarshal(request.Payload, &given)

	if request.Operation == "Kill" {
		if err := kernel.Kill(given.Process); err != nil {
			return values.Encoded(err)
		}

		return []byte(`{"ok":{}}`)
	}

	state, err := kernel.Inspect(given.Target)

	if err != nil {
		return values.Encoded(err)
	}

	return values.Encode(map[string]any{"ok": map[string]string{"state": state.String()}})
}

func (found *process) provider(service string) (string, bool) {
	for _, known := range found.links {
		if known.service == service {
			return known.provider, true
		}
	}

	return "", false
}

func (kernel *Kernel) relink(from, to string) {
	for _, consumer := range kernel.processes {
		for _, known := range consumer.links {
			if known.provider == from {
				known.provider = to
			}
		}
	}
}

func (kernel *Kernel) stop(ended *process, end values.End) error {
	pending := ended.queue
	ended.end = &values.Ended{End: end}
	kernel.Stopped = append(kernel.Stopped, ended.id)
	ended.queue = nil
	ended.rights = nil
	ended.links = nil

	kernel.relink(ended.id, values.AbsentProvider)
	kernel.withdrawCallsOf(ended)

	for _, waiting := range pending {
		switch {
		case waiting.initial:
		case waiting.delivered:
			kernel.reply(waiting, values.Encoded(values.Unknown))
		default:
			kernel.reply(waiting, values.Encoded(values.Closed))
		}
	}

	if ended.id == kernel.Stuck {
		return values.Failed
	}

	return nil
}
