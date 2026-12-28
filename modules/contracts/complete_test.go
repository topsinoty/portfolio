package contracts

import "testing"

func Test_s12_d03_a_view_is_whole_only_with_unique_windows_owned_terminals_and_a_focused_window(t *testing.T) {
	focus, stray := "a", "c"
	cases := []struct {
		windows, owners []string
		focused         *string
		whole           bool
	}{
		{[]string{"a", "b"}, []string{"a"}, &focus, true},
		{[]string{}, []string{}, nil, true},
		{[]string{"a", "a"}, []string{}, nil, false},
		{[]string{"a"}, []string{"a", "a"}, nil, false},
		{[]string{"a"}, []string{"c"}, nil, false},
		{[]string{"a"}, []string{}, &stray, false},
	}
	for _, view := range cases {
		if Complete(view.windows, view.owners, view.focused) != view.whole {
			t.Fatalf("view %v with terminals of %v was not judged whole=%v", view.windows, view.owners, view.whole)
		}
	}
}
