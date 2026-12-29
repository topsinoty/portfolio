package standin

import (
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
)

type call struct {
	id        string
	caller    *process
	onBehalf  string
	provider  string
	request   loader.Request
	steps     []string
	result    string
	initial   bool
	delivered bool
	forwarded bool
	abandoned bool
}

func (kernel *Kernel) Invoke(provider string, request loader.Request) (string, error) {
	made := &call{id: kernel.fresh("call"), provider: provider, request: request}

	return made.id, kernel.admit(made)
}

func (kernel *Kernel) AskLoader(caller string, request loader.Request) (string, error) {
	made := &call{
		id:       kernel.fresh("call"),
		onBehalf: caller,
		provider: loader.LoaderProvider,
		request:  request,
	}

	return made.id, kernel.admit(made)
}

func (kernel *Kernel) admit(made *call) error {
	if made.provider == loader.LoaderProvider || made.provider == loader.ProgramsProvider {
		kernel.inbox = append(kernel.inbox, made)
		kernel.asked[made.id] = made

		return nil
	}

	return kernel.handOver(made, made.provider)
}

func (kernel *Kernel) handOver(made *call, id string) error {
	provider, err := kernel.running(id)

	if err != nil {
		return err
	}

	if provider.busyThreads() >= provider.threads {
		return values.Exhausted
	}

	behaviour := kernel.enter(provider, made.request)
	made.provider = id
	made.steps = behaviour.Steps
	made.result = behaviour.Result
	provider.queue = append(provider.queue, made)

	return nil
}

func (kernel *Kernel) enter(provider *process, request loader.Request) Behaviour {
	entered := Entered{
		Process:   provider.id,
		Module:    provider.module,
		Operation: request.Operation,
		Payload:   string(request.Payload),
	}

	if request.Operation != "" {
		kernel.Entered = append(kernel.Entered, entered)
	}

	return kernel.Behave(entered)
}

func (kernel *Kernel) Take(id string) ([]byte, bool, error) {
	outcome, taken := kernel.results[id]
	delete(kernel.results, id)

	return outcome, taken, nil
}

func (kernel *Kernel) Untaken() int {
	return len(kernel.results)
}

func (kernel *Kernel) Abandon(id string) error {
	for _, provider := range kernel.processes {
		for _, waiting := range provider.queue {
			if waiting.id != id {
				continue
			}

			if waiting.delivered {
				waiting.abandoned = true

				return values.Unknown
			}

			provider.drop(waiting)

			return values.Cancelled
		}
	}

	return values.Timeout
}

func (kernel *Kernel) Receive() (loader.Asked, bool, error) {
	if len(kernel.inbox) == 0 {
		return loader.Asked{}, false, nil
	}

	next := kernel.inbox[0]
	kernel.inbox = kernel.inbox[1:]
	next.delivered = next.provider == loader.LoaderProvider
	asked := loader.Asked{Call: next.id, Caller: next.onBehalf, Request: next.request}

	if next.caller != nil {
		asked.Caller = next.caller.id
	}

	return asked, true, nil
}

func (kernel *Kernel) Answer(id string, outcome []byte) error {
	waiting, known := kernel.asked[id]

	if !known {
		return values.Missing
	}

	delete(kernel.asked, id)
	kernel.reply(waiting, outcome)

	return nil
}

func (kernel *Kernel) Forward(id, target string) error {
	waiting, known := kernel.asked[id]

	if !known || waiting.provider != loader.ProgramsProvider {
		return values.Missing
	}

	if err := kernel.handOver(waiting, target); err != nil {
		return err
	}

	waiting.forwarded = true

	delete(kernel.asked, id)

	return nil
}

func (kernel *Kernel) reply(answered *call, outcome []byte) {
	switch {
	case answered.abandoned:
	case answered.caller == nil:
		kernel.results[answered.id] = outcome
	case answered.caller.end == nil:
		kernel.wake(answered.caller, outcome)
	}
}

func (kernel *Kernel) wake(caller *process, outcome []byte) {
	caller.blocked = false
	kernel.Answers = append(kernel.Answers, string(outcome))

	if len(caller.queue) > 0 {
		caller.queue[0].result = string(outcome)
	}
}

func (kernel *Kernel) withdrawCallsOf(caller *process) {
	kernel.inbox = slices.DeleteFunc(kernel.inbox, func(waiting *call) bool {
		if waiting.caller == caller {
			delete(kernel.asked, waiting.id)
		}

		return waiting.caller == caller
	})

	for _, provider := range kernel.processes {
		for _, made := range slices.Clone(provider.queue) {
			if made.initial || made.caller != caller {
				continue
			}

			if made.forwarded {
				provider.drop(made)
				_ = kernel.stop(provider, loader.Killed)
			} else if !made.delivered {
				provider.drop(made)
			}
		}
	}
}
