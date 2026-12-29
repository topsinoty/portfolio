package core

import (
	"slices"

	"topsinoty.com/lib/go/values"
)

type Limits struct {
	MemoryBytes      uint64
	Threads          int
	OutstandingCalls int
}

type Need struct {
	Target string
	Action string
}

type Staged struct {
	Module  string
	Profile string
	Image   []byte
	Limits  Limits
	Needs   []Need
	Roles   []string
}

type Ended struct {
	End  End
	Code *int32
}

type End uint8

const (
	Exited End = iota
	Killed
	Faulted
)

var ends = [...]string{"EXITED", "KILLED", "FAULTED"}

func (end End) String() string { return ends[end] }

type process struct {
	id        string
	domain    string
	limits    Limits
	needs     []Need
	roles     []string
	threadIDs []string
	suspended bool
	serving   bool
	retiring  bool
	ended     *Ended
}

type processes struct {
	threadLimit int
	known       map[string]*process
	live        []*process
	threads     map[string]*thread
}

func newProcesses(threadLimit int) processes {
	return processes{
		threadLimit: threadLimit,
		known:       map[string]*process{},
		threads:     map[string]*thread{},
	}
}

func (processes *processes) add(id, initialThread, domain string, staged Staged) {
	started := &process{
		id:        id,
		domain:    domain,
		limits:    staged.Limits,
		needs:     staged.Needs,
		roles:     staged.Roles,
		suspended: true,
	}

	processes.known[id] = started
	processes.live = append(processes.live, started)
	processes.addThread(id, initialThread)
}

func (processes *processes) find(id string) (process, error) {
	found, known := processes.known[id]

	if !known {
		return process{}, values.Missing
	}

	return *found, nil
}

func (processes *processes) findLive(id string) (process, error) {
	found, err := processes.find(id)

	if err == nil && found.ended != nil {
		err = values.Closed
	}

	return found, err
}

func (processes *processes) isLive(id string) bool {
	_, err := processes.findLive(id)

	return err == nil
}

func (processes *processes) liveDomains() []string {
	var domains []string

	for _, process := range processes.live {
		domains = append(domains, process.domain)
	}

	return domains
}

func (processes *processes) state(id string) (State, error) {
	found, err := processes.find(id)

	switch {
	case err != nil || found.ended != nil:
		return Terminated, err
	case found.suspended:
		return Suspended, nil
	}

	return Active, nil
}

func (processes *processes) setSuspended(target string, suspended bool) error {
	if thread, known := processes.threads[target]; known {
		if thread.terminated {
			return values.Closed
		}

		thread.suspended = suspended

		return nil
	}

	if _, err := processes.findLive(target); err != nil {
		return err
	}

	processes.known[target].suspended = suspended

	return nil
}

func (processes *processes) retire(id string) {
	processes.known[id].retiring = true
}

func (processes *processes) retired() []string {
	var found []string

	for _, process := range processes.live {
		if process.retiring {
			found = append(found, process.id)
		}
	}

	return found
}

func (processes *processes) end(id string, ended Ended) {
	ending := processes.known[id]
	ending.ended = &ended

	for _, thread := range ending.threadIDs {
		processes.threads[thread].terminated = true
	}

	processes.live = slices.DeleteFunc(processes.live, func(other *process) bool {
		return other == ending
	})
}
