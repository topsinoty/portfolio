package main

import "testing"

func Test_s08_a_stored_tree_with_a_missing_directory_or_an_unresolved_path_is_refused(t *testing.T) {
	for _, stored := range []string{`{"/home/x":"AA=="}`, `{"/":null,"/a/../b":null}`} {
		if _, err := decode([]byte(stored)); err != invalid {
			t.Fatalf("%s decoded with %v", stored, err)
		}
	}
}
