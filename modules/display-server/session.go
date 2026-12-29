package main

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/libauthpol/caller"
	"topsinoty.com/os/share/contracts/call/files"
	"topsinoty.com/os/share/contracts/types"
)

func save(snapshot types.Snapshot) (types.ID, error) {
	if err := caller.Allowed(policy, "os.session#Session", "Save"); err != nil {
		return "", err
	}

	previous, err := replaced(snapshot.Revision)

	if err != nil {
		return "", err
	}

	if !complete(snapshot) {
		return "", values.Invalid
	}

	processes := detach(snapshot.Windows.Slice())
	next := record{Focused: snapshot.Focused.Some(), Windows: snapshot.Windows}
	next.Revision = values.Pin(values.Encode(next))
	next.Surfaces = map[string]surface{}

	for _, window := range snapshot.Windows.Slice() {
		if held, found := previous.Surfaces[string(window.Key)]; found {
			next.Surfaces[string(window.Key)] = held
		}
	}

	return types.ID(next.Revision), publish(next, processes)
}

func replaced(revision string) (record, error) {
	if revision == "" {
		return record{}, nil
	}

	kept, err := load()

	if err == nil && kept.Revision != revision {
		return record{}, values.Conflict
	}

	return kept, err
}

func complete(snapshot types.Snapshot) bool {
	keys := map[types.ID]bool{}

	for _, window := range snapshot.Windows.Slice() {
		if keys[window.Key] {
			return false
		}

		keys[window.Key] = true
	}

	focused := snapshot.Focused.Some()

	return focused == nil || keys[*focused]
}

func detach(windows []types.Window) map[string]string {
	processes := map[string]string{}

	for index := range windows {
		window := &windows[index]

		if process := window.Process.Some(); process != nil {
			processes[string(*process)] = string(window.Key)
		}

		window.Process = cm.None[types.ProcessID]()
	}

	return processes
}

func restore() (cm.Option[types.Snapshot], error) {
	none := cm.None[types.Snapshot]()

	if err := caller.Allowed(policy, "os.session#Session", "Restore"); err != nil {
		return none, err
	}

	kept, err := load()

	if err != nil || kept.Revision == "" {
		return none, err
	}

	if err := wire.Ended(files.Restore(kept.FilesRevision)); err != nil {
		return none, err
	}

	return cm.Some(types.Snapshot{
		Focused:  wire.Optional(kept.Focused),
		Revision: kept.Revision,
		Windows:  kept.Windows,
	}), nil
}
