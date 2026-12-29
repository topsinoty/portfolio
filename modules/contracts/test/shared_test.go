package test_test

import (
	"errors"
	"math"
	"testing"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/os/share/contracts/types"
)

func Test_a_failure_crosses_a_contract_and_back_unchanged(t *testing.T) {
	failures := []error{nil}

	for reason := values.Invalid; reason <= values.Timeout; reason++ {
		failures = append(failures, reason)
	}

	for ending := values.Failed; ending <= values.Cancelled; ending++ {
		failures = append(failures, ending)
	}

	for _, err := range failures {
		if wire.Ended(wire.Done(err)) != err {
			t.Error(err)
		}

		id, found := wire.ID(wire.Identified[types.ID]("a", err))

		if found != err || (err != nil) != (id == "") {
			t.Error(id, err)
		}
	}
}

func Test_an_error_no_contract_names_is_a_failure_and_never_a_refusal(t *testing.T) {
	unnamed := errors.New("unnamed")

	if got := wire.Ended(wire.Done(unnamed)); got != values.Failed {
		t.Error(got)
	}

	if _, err := values.Decode(values.Encoded(unnamed)); err != values.Failed {
		t.Error(err)
	}
}

func Test_an_interruption_outweighs_the_refusal_it_comes_with(t *testing.T) {
	both := errors.Join(values.Missing, values.Unknown)

	if got := wire.Ended(wire.Done(both)); got != values.Unknown {
		t.Error(got)
	}

	if _, err := values.Decode(values.Encoded(both)); err != values.Unknown {
		t.Error(err)
	}
}

func Test_a_failure_is_described_by_its_kind_and_reason(t *testing.T) {
	if got := wire.Described(values.Missing); got != "refused MISSING" {
		t.Error(got)
	}

	if got := wire.Described(values.Unknown); got != "interrupted UNKNOWN" {
		t.Error(got)
	}
}

func Test_an_answer_carries_its_value_or_its_failure(t *testing.T) {
	answered, err := wire.Take(wire.Answer[wire.Blob](cm.ToList([]byte("a")), nil))

	if err != nil || string(answered.Slice()) != "a" {
		t.Error(err, answered)
	}

	refused, err := wire.Take(
		wire.Answer[wire.Blob](cm.ToList([]byte("a")), values.Busy),
	)

	if !errors.Is(err, values.Busy) || refused.Len() != 0 {
		t.Error(err, refused)
	}
}

func Test_a_deadline_past_the_last_tick_is_invalid(t *testing.T) {
	const last = 1 << 53

	cases := []struct {
		tick, interval uint64
		want           string
	}{
		{0, 1, "ok"},
		{last - 1, 1, "ok"},
		{0, last, "ok"},
		{0, 0, "INVALID"},
		{last, 1, "INVALID"},
		{0, last + 1, "INVALID"},
		{math.MaxUint64, math.MaxUint64, "INVALID"},
	}

	for _, given := range cases {
		deadline, err := values.Deadline(given.tick, given.interval)
		test.Expect(t, err, given.want)

		if err == nil && deadline != given.tick+given.interval {
			t.Error(given, deadline)
		}
	}
}

func Test_json_with_anything_unknown_trailing_or_missing_is_invalid(t *testing.T) {
	for source, want := range map[string]string{
		`{"service":"a","version":"1","pin":"p"}`:           "ok",
		`{"service":"a","version":"1","pin":"p"}}`:          "INVALID",
		`{"service":"a","version":"1","pin":"p"} {}`:        "INVALID",
		`{"service":"a","version":"1","pin":"p","other":1}`: "INVALID",
		`{"service":"a","version":"1"}`:                     "INVALID",
		`null`:                                              "INVALID",
		``:                                                  "INVALID",
	} {
		_, err := input.JSON[values.Contract]([]byte(source), "required")
		test.Expect(t, err, want)
	}

	_, err := input.JSON[map[string][]byte]([]byte("null"), "required")
	test.Expect(t, err, "INVALID")

	_, err = input.JSON[map[string][]byte]([]byte("{}"), "required")
	test.Expect(t, err, "ok")
}
