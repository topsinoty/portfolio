package displayserver

import "topsinoty.com/os/share/contracts/types"

func Complete(windows types.Windows, terminals types.Terminals, focused *string) bool {
	keys := map[types.ID]bool{}

	for _, window := range windows.Slice() {
		keys[window.Key] = true
	}

	claimed := map[types.ID]bool{}

	for _, terminal := range terminals.Slice() {
		if !keys[terminal.WindowKey] || claimed[terminal.WindowKey] {
			return false
		}

		claimed[terminal.WindowKey] = true
	}

	return len(keys) == len(windows.Slice()) && (focused == nil || keys[types.ID(*focused)])
}
