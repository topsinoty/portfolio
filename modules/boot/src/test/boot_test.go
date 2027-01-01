package boot_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/values"
)

const journalAddress = "https://site/seeds/journal.wasm"

func Test_b03_b09_the_seeds_read_through_network_reach_the_kernel_in_one_initialize(t *testing.T) {
	boot, called := powered(served(t, map[string][]byte{journalAddress: packed(journalManifest)}), nil)

	code, text := boot.Run(command(journalAddress))

	if code != 0 || text != "" || len(called.handovers) != 1 {
		t.Fatal(code, text, called.handovers)
	}

	handover := called.handovers[0]
	seed := handover.Seeds[0]

	if handover.Epoch != "epoch-1" || handover.Init != "journal" ||
		!slices.Equal(handover.Arguments, []string{"--start", "fs"}) {
		t.Fatal(handover)
	}

	if handover.Capacity.Threads != 512 || handover.Capacity.Budget != 50 || handover.Capacity.Limits.Threads != 16 {
		t.Fatal(handover.Capacity)
	}

	if seed.Module != "journal" || seed.Profile != "browser-component" ||
		!slices.Equal(seed.Serves, []string{"os.journal#Journal"}) {
		t.Fatal(seed)
	}

	if len(seed.Needs) != 1 || seed.Needs[0].Action != "Origin" || seed.Limits.OutstandingCalls != 4 {
		t.Fatal(seed)
	}
}

func Test_b01_b06_a_refused_initialize_ends_the_run_with_the_kernels_outcome(t *testing.T) {
	for _, refusal := range []error{values.Conflict, values.Missing} {
		boot, called := powered(served(t, nil), refusal)

		code, text := boot.Run(command())

		if code != 1 || !strings.Contains(text, refusal.Error()) || len(called.handovers) != 1 {
			t.Fatal(code, text)
		}
	}
}

func Test_b12_wrong_arguments_give_the_usage_and_reach_no_kernel(t *testing.T) {
	boot, called := powered(served(t, nil), nil)

	for _, arguments := range [][]string{
		{"--epoch", "epoch-1", "--profile", profileAddress},
		{"--profile", profileAddress, "--init", "journal"},
		{"--epoch", "epoch-1", "--init", "journal", "--unknown"},
	} {
		code, text := boot.Run(arguments)

		if code != 2 || !strings.HasPrefix(text, "usage: ") {
			t.Fatal(arguments, code, text)
		}
	}

	if len(called.handovers) != 0 {
		t.Fatal(called.handovers)
	}
}

func Test_b12_a_seed_without_a_manifest_or_unread_ends_the_run_naming_it(t *testing.T) {
	broken := "https://site/seeds/broken.wasm"
	absent := "https://site/seeds/absent.wasm"
	boot, called := powered(served(t, map[string][]byte{broken: header}), nil)

	for _, address := range []string{broken, absent} {
		code, text := boot.Run(command(address))

		if code != 1 || !strings.Contains(text, address) {
			t.Fatal(code, text)
		}
	}

	if len(called.handovers) != 0 {
		t.Fatal(called.handovers)
	}
}

func Test_b12_the_bootloader_hands_over_a_seed_whose_pin_needs_and_profile_it_does_not_check(t *testing.T) {
	odd := strings.NewReplacer(
		`profile = "browser-component"`, `profile = "elsewhere"`,
		`action = "Origin"`, `action = "Anything"`,
	).Replace(journalManifest)
	boot, called := powered(served(t, map[string][]byte{journalAddress: packed(odd)}), nil)

	code, text := boot.Run(command(journalAddress))

	if code != 0 || called.handovers[0].Seeds[0].Profile != "elsewhere" {
		t.Fatal(code, text)
	}
}
