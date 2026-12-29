package standin

import (
	"slices"
	"strconv"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
	"topsinoty.com/modules/boot/loader"
)

type Kernel struct {
	Behave    func(Entered) Behaviour
	Released  []string
	Exclusive map[string]bool
	Stuck     string
	Full      bool
	Clock     uint64
	Policy    string
	Capacity  core.Capacity
	Staged    map[string]loader.Staged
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
		Staged:    map[string]loader.Staged{},
		asked:     map[string]*call{},
		results:   map[string][]byte{},
	}
}

func (kernel *Kernel) Initialize(_, policy string, capacity core.Capacity) error {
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

func (kernel *Kernel) Stage(staged loader.Staged) error {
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

	started.queue = []*call{{initial: true, steps: kernel.enter(started, loader.Request{}).Steps}}
	kernel.processes = append(kernel.processes, started)
	kernel.Spawned = append(kernel.Spawned, module)

	return started.id, started.thread(), nil
}

func (kernel *Kernel) Grant(right loader.Right) (string, error) {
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

	if kernel.Exclusive[from] && to != loader.AbsentProvider {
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

func (kernel *Kernel) Inspect(target string) (loader.State, error) {
	for _, found := range kernel.processes {
		if found.thread() != target {
			continue
		}

		switch {
		case found.end != nil:
			return loader.Terminated, nil
		case found.suspended:
			return loader.Suspended, nil
		case found.blocked || !found.starting():
			return loader.Waiting, nil
		}

		return loader.Ready, nil
	}

	return loader.Terminated, values.Missing
}

func (kernel *Kernel) Wait(target string) (loader.Ended, error) {
	found, err := kernel.find(target)

	if err != nil {
		return loader.Ended{}, err
	}

	if found.end == nil {
		return loader.Ended{}, values.Busy
	}

	return *found.end, nil
}

func (kernel *Kernel) Kill(target string) error {
	found, err := kernel.running(target)

	if err != nil {
		return err
	}

	return kernel.stop(found, loader.Killed)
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

func (kernel *Kernel) Check(rules []loader.Rule, roles []string, target, action string) error {
	allows := func(rule loader.Rule) bool {
		return rule.Target == target && rule.Action == action && slices.Contains(roles, rule.Role)
	}

	if !slices.ContainsFunc(rules, allows) {
		return values.Denied
	}

	return nil
}
