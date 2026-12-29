package core

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type process struct {
	id        string
	domain    string
	limits    values.Limits
	needs     []values.Need
	roles     []string
	threadIDs []string
	suspended bool
	serving   bool
	retiring  bool
	ended     *values.Ended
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

func (processes *processes) add(id, initialThread, domain string, staged values.Staged) {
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

func (processes *processes) state(id string) (values.State, error) {
	found, err := processes.find(id)

	switch {
	case err != nil || found.ended != nil:
		return values.Terminated, err
	case found.suspended:
		return values.Suspended, nil
	}

	return values.Active, nil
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

func (processes *processes) end(id string, ended values.Ended) {
	ending := processes.known[id]
	ending.ended = &ended

	for _, thread := range ending.threadIDs {
		processes.threads[thread].terminated = true
	}

	processes.live = slices.DeleteFunc(processes.live, func(other *process) bool {
		return other == ending
	})
}
