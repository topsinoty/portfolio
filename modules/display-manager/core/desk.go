package core

import (
	"slices"
	"strconv"
	"strings"

	"topsinoty.com/modules/contracts/values"
)

type Window struct {
	Key         string
	Application string
	Process     string
	X           int32
	Y           int32
	Width       uint64
	Height      uint64
	Minimized   bool
}

type Desk struct {
	Revision string
	Windows  []Window
	Focused  string
}

func (desk Desk) with(change Change) (Desk, error) {
	next := desk
	next.Windows = slices.Clone(desk.Windows)

	if err := change.edit(&next); err != nil {
		return desk, err
	}

	return next, nil
}

func (desk *Desk) window(key string) (*Window, error) {
	at := slices.IndexFunc(desk.Windows, func(window Window) bool { return window.Key == key })

	if at < 0 {
		return nil, values.Missing
	}

	return &desk.Windows[at], nil
}

func (desk *Desk) remove(key string) {
	desk.Windows = slices.DeleteFunc(desk.Windows, func(window Window) bool { return window.Key == key })
}

func (desk *Desk) unfocus(key string) {
	if desk.Focused == key {
		desk.Focused = ""
	}
}

func (desk *Desk) freshKey() string {
	var highest uint64

	for _, window := range desk.Windows {
		digits, numbered := strings.CutPrefix(window.Key, "w")

		if number, err := strconv.ParseUint(digits, 10, 64); numbered && err == nil {
			highest = max(highest, number)
		}
	}

	return "w" + strconv.FormatUint(highest+1, 10)
}
