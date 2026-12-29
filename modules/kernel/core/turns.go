package core

import "slices"

const patience = 16

type place struct {
	thread string
	passes int
}

type turns struct {
	line []place
}

func (turns *turns) join(thread string) {
	turns.line = append(turns.line, place{thread: thread})
}

func (turns *turns) leave(threads ...string) {
	turns.line = slices.DeleteFunc(turns.line, func(place place) bool {
		return slices.Contains(threads, place.thread)
	})
}

func (turns *turns) next(ready func(thread string) bool) (string, bool) {
	at := slices.IndexFunc(turns.line, func(place place) bool {
		return place.passes == 0 && ready(place.thread)
	})

	if at < 0 {
		at = slices.IndexFunc(turns.line, func(place place) bool { return ready(place.thread) })
	}

	if at < 0 {
		return "", false
	}

	picked := turns.line[at].thread
	turns.line = slices.Delete(turns.line, at, at+1)

	for passed := range turns.line {
		if turns.line[passed].passes > 0 && ready(turns.line[passed].thread) {
			turns.line[passed].passes--
		}
	}

	turns.join(picked)

	return picked, true
}

func (turns *turns) letOthersPass(thread string) {
	for at := range turns.line {
		if turns.line[at].thread == thread {
			turns.line[at].passes = patience
		}
	}
}

func (turns *turns) anyReady(ready func(thread string) bool) bool {
	return slices.ContainsFunc(turns.line, func(place place) bool { return ready(place.thread) })
}
