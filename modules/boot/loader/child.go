package loader

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type child struct {
	*Instance
	owner   string
	role    string
	calls   []string
	outcome []byte
}

func (loader *Loader) adopt(started *child) {
	loader.children = append(loader.children, started)
	loader.Unpublished[started.Process] = started.Instance
}

func (loader *Loader) owned(caller, process string) (*child, error) {
	for _, found := range loader.children {
		if found.Process != process || found.owner != caller {
			continue
		}

		if _, over := loader.ended(process); !over {
			return found, nil
		}
	}

	return nil, values.Missing
}

func (loader *Loader) send(receiver *child, operation string, payload []byte) error {
	call, err := loader.kernel.Invoke(receiver.Process, values.Request{
		Service:   receiver.role,
		Operation: operation,
		Payload:   payload,
	})

	if err != nil {
		return err
	}

	receiver.calls = append(receiver.calls, call)

	return nil
}

func (loader *Loader) Cancel(caller, process string) error {
	found, err := loader.owned(caller, process)

	if err != nil {
		return err
	}

	return loader.end(found)
}

func (loader *Loader) end(found *child) error {
	if _, over := loader.ended(found.Process); over {
		return nil
	}

	refused := loader.collect(found)

	if len(found.calls) > 0 {
		loader.stopped = append(loader.stopped, found.Module)
	}

	return errors.Join(refused, loader.kernel.Kill(found.Process), loader.collect(found))
}

func (loader *Loader) collect(found *child) error {
	var (
		waiting []string
		refused error
	)

	for _, call := range found.calls {
		outcome, taken, err := loader.kernel.Take(call)

		refused = errors.Join(refused, err)

		switch {
		case !taken:
			waiting = append(waiting, call)
		case found.role == Program:
			found.outcome = outcome
		}
	}

	found.calls = waiting

	return refused
}

func (loader *Loader) Stopped() []string {
	stopped := loader.stopped
	loader.stopped = nil

	return stopped
}

func (loader *Loader) Reap() (bool, error) {
	var (
		kept    []*child
		refused error
	)

	for _, found := range loader.children {
		refused = errors.Join(refused, loader.collect(found))

		_, over := loader.ended(found.Process)
		_, orphaned := loader.ended(found.owner)

		if orphaned || found.outcome != nil {
			refused = errors.Join(refused, loader.end(found))
			over = true
		}

		unsent := found.outcome != nil && errors.Is(loader.finish(found), values.Exhausted)

		if unsent || !over {
			kept = append(kept, found)
		}
	}

	moved := len(kept) < len(loader.children)
	loader.children = kept

	return moved, refused
}
