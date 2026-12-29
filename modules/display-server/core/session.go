package core

import (
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type Session struct {
	Arrangement
	Revision      string
	FilesRevision string
	Held          map[string]Surface
}

type Arrangement struct {
	Windows []Window
	Focused *string
}

type Window struct {
	Key         string
	Application string
	X           int32
	Y           int32
	Width       uint64
	Height      uint64
	Minimized   bool
}

type Surface struct {
	Title string
	Text  string
	Field *Field
}

type Field struct {
	Label string
	Text  string
}

func (session Session) validate() error {
	for key := range session.Held {
		if !session.hasWindow(key) {
			return values.Invalid
		}
	}

	return session.Arrangement.validate()
}

func (arrangement Arrangement) validate() error {
	keys := map[string]bool{}

	for _, window := range arrangement.Windows {
		if keys[window.Key] {
			return values.Invalid
		}

		keys[window.Key] = true
	}

	if arrangement.Focused != nil && !keys[*arrangement.Focused] {
		return values.Invalid
	}

	return nil
}

func (arrangement Arrangement) hasWindow(key string) bool {
	return slices.ContainsFunc(arrangement.Windows, func(window Window) bool { return window.Key == key })
}

func (session Session) rearranged(arrangement Arrangement) Session {
	next := Session{
		Arrangement: arrangement,
		Revision:    values.Pin(values.Encode(arrangement)),
		Held:        maps.Clone(session.Held),
	}

	maps.DeleteFunc(next.Held, func(key string, _ Surface) bool { return !next.hasWindow(key) })

	return next
}

func (session Session) withSurface(key string, surface Surface) Session {
	held := map[string]Surface{}
	maps.Copy(held, session.Held)
	held[key] = surface
	session.Held = held

	return session
}
