package standin

import (
	"slices"
	"strconv"

	"topsinoty.com/modules/contracts/values"
)

type Kernel struct {
	Behave    func(Entered) Behaviour
	Released  []string
	Exclusive map[string]bool
	Stuck     string
	Full      bool
	Clock     uint64
	Policy    string
	Capacity  values.Capacity
	Staged    map[string]values.Staged
	Spawned   []string
	Entered   []Entered
	Answers   []string
	Stopped   []string
	Left      []string

	live      bool
	issued    int
	processes []*process
	inbox     []*call
	asked     map[string]*call
	results   map[string][]byte
}

type Entered struct {
	Process   string
	Module    string
	Operation string
	Payload   string
}

type Behaviour struct {
	Steps  []string
	Result string
}

func New(behave func(Entered) Behaviour) *Kernel {
	return &Kernel{
		Behave:    behave,
		Exclusive: map[string]bool{},
		Staged:    map[string]values.Staged{},
		asked:     map[string]*call{},
		results:   map[string][]byte{},
	}
}

func (kernel *Kernel) Initialize(_, policy string, capacity values.Capacity) error {
	if kernel.live {
		return values.Conflict
	}

	kernel.live = true
	kernel.Policy = policy
	kernel.Capacity = capacity

	return nil
}

func (kernel *Kernel) Halt(string) error {
	for _, found := range kernel.processes {
		if found.end == nil {
			kernel.Left = append(kernel.Left, found.module)
		}
	}

	kernel.live = false
	kernel.processes = nil

	return nil
}

func (kernel *Kernel) Now() (uint64, error) {
	kernel.Clock++

	return kernel.Clock, nil
}

func (kernel *Kernel) Stage(staged values.Staged) error {
	if !kernel.live {
		return values.Closed
	}

	kernel.Staged[staged.Module] = staged

	return nil
}

func (kernel *Kernel) Spawn(module string) (id, thread string, err error) {
	if kernel.Full {
		return "", "", values.Exhausted
	}

	started := &process{
		id:        kernel.fresh("process"),
		module:    module,
		threads:   kernel.Staged[module].Limits.Threads,
		suspended: true,
	}

	started.queue = []*call{{initial: true, steps: kernel.enter(started, values.Request{}).Steps}}
	kernel.processes = append(kernel.processes, started)
	kernel.Spawned = append(kernel.Spawned, module)

	return started.id, started.thread(), nil
}

func (kernel *Kernel) Grant(right values.Right) (string, error) {
	subject, err := kernel.running(right.Subject)

	if err != nil {
		return "", err
	}

	subject.rights = append(subject.rights, right)

	return kernel.fresh("grant"), nil
}

func (kernel *Kernel) Link(consumer, provider, _ string, contract values.Contract) error {
	linked, err := kernel.running(consumer)

	if err != nil {
		return err
	}

	linked.links = append(linked.links, &link{service: contract.Service, provider: provider})

	return nil
}

func (kernel *Kernel) Retarget(from, to string) error {
	retired, err := kernel.running(from)

	if err != nil {
		return err
	}

	if kernel.Exclusive[from] && to != values.AbsentProvider {
		return values.Busy
	}

	kernel.relink(from, to)

	retired.retiring = true

	return nil
}

func (kernel *Kernel) Resume(target string) error {
	resumed, err := kernel.running(target)

	if err == nil {
		resumed.suspended = false
	}

	return err
}

func (kernel *Kernel) Suspend(target string) error {
	suspended, err := kernel.running(target)

	if err == nil {
		suspended.suspended = true
	}

	return err
}

func (kernel *Kernel) Inspect(target string) (values.State, error) {
	for _, found := range kernel.processes {
		if found.thread() != target {
			continue
		}

		switch {
		case found.end != nil:
			return values.Terminated, nil
		case found.suspended:
			return values.Suspended, nil
		case found.blocked || !found.starting():
			return values.Waiting, nil
		}

		return values.Ready, nil
	}

	return values.Terminated, values.Missing
}

func (kernel *Kernel) Wait(target string) (values.Ended, error) {
	found, err := kernel.find(target)

	if err != nil {
		return values.Ended{}, err
	}

	if found.end == nil {
		return values.Ended{}, values.Busy
	}

	return *found.end, nil
}

func (kernel *Kernel) Kill(target string) error {
	found, err := kernel.running(target)

	if err != nil {
		return err
	}

	return kernel.stop(found, values.Killed)
}

func (kernel *Kernel) fresh(kind string) string {
	kernel.issued++

	return kind + "-" + strconv.Itoa(kernel.issued)
}

func (kernel *Kernel) find(id string) (*process, error) {
	at := slices.IndexFunc(kernel.processes, func(found *process) bool { return found.id == id })

	if at < 0 {
		return nil, values.Missing
	}

	return kernel.processes[at], nil
}

func (kernel *Kernel) running(id string) (*process, error) {
	found, err := kernel.find(id)

	if err == nil && found.end != nil {
		return nil, values.Closed
	}

	return found, err
}
