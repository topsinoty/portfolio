package main

import "github.com/BurntSushi/toml"

type approval struct {
	target string
	action string
}

func rules(source string) (map[approval]bool, bool) {
	var parsed struct {
		Allow []struct {
			Target *string
			Action *string
		}
	}
	approved := map[approval]bool{}
	meta, failure := toml.Decode(source, &parsed)
	if failure != nil || !meta.IsDefined("allow") {
		return approved, false
	}
	for _, entry := range parsed.Allow {
		if entry.Target == nil || entry.Action == nil {
			return approved, false
		}
		approved[approval{target: *entry.Target, action: *entry.Action}] = true
	}
	return approved, true
}

func main() {}
