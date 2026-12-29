package standin

import "topsinoty.com/modules/contracts/values"

type Inventory struct {
	Alive  int
	Rights int
	Links  int
}

func (kernel *Kernel) Inventory() Inventory {
	var held Inventory

	for _, found := range kernel.processes {
		if found.end == nil {
			held.Alive++
		}

		held.Rights += len(found.rights)
		held.Links += len(found.links)
	}

	return held
}

func (kernel *Kernel) Alive(module string) []string {
	var alive []string

	for _, found := range kernel.processes {
		if found.end == nil && found.module == module {
			alive = append(alive, found.id)
		}
	}

	return alive
}

func (kernel *Kernel) Ended(id string) bool {
	found, err := kernel.find(id)

	return err != nil || found.end != nil
}

func (kernel *Kernel) Suspended(id string) bool {
	found, err := kernel.find(id)

	return err == nil && found.suspended
}

func (kernel *Kernel) Rights(id string) []values.Right {
	found, err := kernel.find(id)

	if err != nil {
		return nil
	}

	return found.rights
}

func (kernel *Kernel) Provider(consumer, service string) string {
	found, err := kernel.find(consumer)

	if err != nil {
		return ""
	}

	provider, _ := found.provider(service)

	return provider
}

func (kernel *Kernel) Ask(caller string, request values.Request) error {
	found, err := kernel.running(caller)

	if err != nil {
		return err
	}

	kernel.ask(found, request)

	return nil
}

func (kernel *Kernel) Crash(id string) error {
	found, err := kernel.running(id)

	if err != nil {
		return err
	}

	return kernel.stop(found, values.Faulted)
}
