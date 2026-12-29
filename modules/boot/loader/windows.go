package loader

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

const applicationService = "os.application#Application"

var noInput = []byte("{}")

type windows struct {
	kernel   Kernel
	encoding Encoding
	open     []*window
}

type window struct {
	*process
	opener string
}

func (windows *windows) add(started *process, opener string) {
	windows.open = append(windows.open, &window{process: started, opener: opener})
}

func (windows *windows) openedBy(caller, id string) (*window, error) {
	for _, found := range windows.open {
		if found.id == id && found.opener == caller && !found.ended() {
			return found, nil
		}
	}

	return nil, values.Missing
}

func (windows *windows) show(caller, id string) error {
	return windows.send(caller, id, "Show", noInput)
}

func (windows *windows) input(caller, id, text string, entered bool) error {
	return windows.send(caller, id, "Input", windows.encoding.Input(text, entered))
}

func (windows *windows) send(caller, id, operation string, payload []byte) error {
	shown, err := windows.openedBy(caller, id)

	if err != nil {
		return err
	}

	return shown.send(Request{Service: applicationService, Operation: operation, Payload: payload})
}

func (windows *windows) sendResult(finished *launched) error {
	launcher := slices.IndexFunc(windows.open, func(found *window) bool {
		return found.id == finished.launcher && !found.ended()
	})

	if launcher < 0 {
		return nil
	}

	return windows.open[launcher].send(Request{
		Service:   applicationService,
		Operation: "Finish",
		Payload:   windows.encoding.Finish(finished.id, finished.outcome),
	})
}

func (windows *windows) reap(reports *reports) (removed bool, refused error) {
	var open []*window

	for _, found := range windows.open {
		refused = errors.Join(refused, found.collectOutcomes())

		if _, orphaned := endOf(windows.kernel, found.opener); orphaned {
			refused = errors.Join(refused, found.stop())
		}

		if found.ended() {
			reports.add(found.process, found.unfinished)
		} else {
			open = append(open, found)
		}
	}

	removed = len(open) < len(windows.open)
	windows.open = open

	return removed, refused
}

func (windows *windows) stopAll() error {
	var refused error

	for _, found := range windows.open {
		refused = errors.Join(refused, found.stop())
	}

	return refused
}

func (windows *windows) processes() []*process {
	var open []*process

	for _, found := range windows.open {
		open = append(open, found.process)
	}

	return open
}
