package boot_test

import (
	"bytes"
	"encoding/json"
	"slices"
	"testing"

	"github.com/BurntSushi/toml"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/libauthpol"
)

func shippedSeeds(t *testing.T) ([]byte, [][]byte) {
	t.Helper()
	source := shipped(t, "os/etc/plan.toml")

	var written struct {
		Seeds []string `toml:"seeds"`
	}

	if failure := toml.Unmarshal(source, &written); failure != nil {
		t.Fatal(failure)
	}

	var seeds [][]byte

	for _, name := range written.Seeds {
		seeds = append(seeds, shipped(t, "modules/"+name+"/build/artifact.wasm"))
	}

	return source, seeds
}

func Test_b10_the_built_policy_is_what_the_shipped_seeds_declare_for_the_roles_they_fill(t *testing.T) {
	source, seeds := shippedSeeds(t)
	found, failure := boot.Derive(source, seeds, desktopSettings(t))
	test.Expect(t, failure, "ok")

	if !bytes.Equal(found.Policy, shipped(t, "os/etc/policy.json")) || len(found.Roles) != 6 ||
		len(found.Choices) != 1 {
		t.Fatal(string(found.Policy))
	}

	var declared struct {
		Approve []libauthpol.Rule `json:"approve"`
	}

	if failure := json.Unmarshal(found.Policy, &declared); failure != nil {
		t.Fatal(failure)
	}

	for _, rule := range declared.Approve {
		if rule.Role == "os.program#Program" && rule.Target != "os.session#Session" {
			t.Fatal(rule)
		}
	}
}

func Test_b10_v02_a_plan_its_seeds_do_not_match_derives_nothing(t *testing.T) {
	source, seeds := shippedSeeds(t)
	swap := func(from, to string) []byte {
		changed := bytes.Replace(source, []byte(from), []byte(to), 1)

		if bytes.Equal(changed, source) {
			t.Fatal(from)
		}

		return changed
	}

	cases := []struct {
		source []byte
		seeds  [][]byte
		want   string
	}{
		{source, seeds[1:], "INVALID"},
		{source, append([][]byte{seeds[1], seeds[0]}, seeds[2:]...), "INVALID"},
		{append([]byte("unread = 1\n"), source...), seeds, "INVALID"},
		{swap("kernel = 'kernel'", ""), seeds, "INVALID"},
		{swap("artifact = 'reset'", "artifact = 'journal'"), seeds, "INVALID"},
		{swap("artifact = 'reset'", "artifact = 'absent'"), seeds, "INVALID"},
		{
			swap(
				"choices = [",
				"choices = [{ role = 'os.program#Program', artifact = 'reset' }, ",
			),
			seeds,
			"INVALID",
		},
		{swap("'os.journal#Journal'", "'os.absent#Absent'"), seeds, "MISSING"},
		{swap("profile = 'browser-component'", "profile = 'other'"), seeds, "UNSUPPORTED"},
	}

	for index, asked := range cases {
		found, failure := boot.Derive(asked.source, asked.seeds, desktopSettings(t))

		if failure.String() != asked.want || len(found.Policy) > 0 {
			t.Fatal(index, failure.String())
		}
	}
}

func Test_b10_start_grants_only_what_the_policy_it_receives_approves(t *testing.T) {
	for _, answered := range inspected(t, `{"id": "desktop", "approve": [], "facilities": []}`) {
		if answered.Err.Rejected.Reason != "DENIED" {
			t.Fatal(answered)
		}
	}
}

func Test_f06_every_value_the_profile_states_is_read(t *testing.T) {
	given := desktopSettings(t)
	lines := bytes.Split(given.Profile, []byte("\n"))
	stated := 0

	for index, line := range lines {
		if !bytes.Contains(line, []byte(" = ")) {
			continue
		}

		stated++

		given.Profile = bytes.Join(slices.Delete(slices.Clone(lines), index, index+1), []byte("\n"))
		_, failure := (&boot.Controller{}).Start(given, emptyPlan(), (&fake{}).system())

		if failure.String() != "UNSUPPORTED" {
			t.Fatal(string(line), failure.String())
		}
	}

	if stated == 0 {
		t.Fatal("the profile states nothing")
	}
}
