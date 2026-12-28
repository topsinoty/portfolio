package contracts

func Complete(windows, owners []string, focused *string) bool {
	keys := map[string]bool{}
	for _, key := range windows {
		keys[key] = true
	}
	claimed := map[string]bool{}
	for _, owner := range owners {
		if !keys[owner] || claimed[owner] {
			return false
		}
		claimed[owner] = true
	}
	return len(keys) == len(windows) && (focused == nil || keys[*focused])
}
