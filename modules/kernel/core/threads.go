package core

import (
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type State uint8

const (
	Suspended State = iota
	Ready
	Running
	Waiting
	Active
	Terminated
)

var states = [...]string{"SUSPENDED", "READY", "RUNNING", "WAITING", "ACTIVE", "TERMINATED"}

func (state State) String() string { return states[state] }

type thread struct {
	owner      *process
	suspended  bool
	waiting    bool
	running    bool
	terminated bool
}

func (processes *processes) requireThreadCapacity() error {
	live := 0

	for _, process := range processes.live {
		live += processes.liveThreadsOf(process)
	}

	if live >= processes.threadLimit {
		return values.Exhausted
	}

	return nil
}

func (processes *processes) requireThreadCapacityIn(id string) error {
	owner := processes.known[id]

	if processes.liveThreadsOf(owner) >= owner.limits.Threads {
		return values.Exhausted
	}

	return processes.requireThreadCapacity()
}

func (processes *processes) liveThreadsOf(owner *process) int {
	live := 0

	for _, id := range owner.threadIDs {
		if !processes.threads[id].terminated {
			live++
		}
	}

	return live
}

func (processes *processes) addThread(id, added string) {
	owner := processes.known[id]
	owner.threadIDs = append(owner.threadIDs, added)
	processes.threads[added] = &thread{owner: owner}
}

func (processes *processes) removeThread(id string) {
	owner := processes.threads[id].owner

	owner.threadIDs = slices.DeleteFunc(owner.threadIDs, func(other string) bool {
		return other == id
	})

	delete(processes.threads, id)
}

func (processes *processes) ownerOf(thread string) process {
	return *processes.threads[thread].owner
}

func (processes *processes) threadState(id string) (State, error) {
	thread, known := processes.threads[id]

	switch {
	case !known:
		return Terminated, values.Missing
	case thread.terminated:
		return Terminated, nil
	case thread.running:
		return Running, nil
	case thread.suspended || thread.owner.suspended:
		return Suspended, nil
	case thread.waiting:
		return Waiting, nil
	}

	return Ready, nil
}

func (processes *processes) setRunning(thread string, running bool) {
	processes.threads[thread].running = running
}

func (processes *processes) setWaiting(thread string, waiting bool) {
	processes.threads[thread].waiting = waiting
}

func (processes *processes) returnThread(id string) (finished bool) {
	returned := processes.threads[id]

	if returned.owner.threadIDs[0] == id {
		returned.waiting = true
		returned.owner.serving = true

		return false
	}

	returned.terminated = true

	return true
}
