package test_test

import (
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
	failures := []values.Failure{{}}

	for reason := values.Invalid; reason <= values.Timeout; reason++ {
		failures = append(failures, values.Rejected(reason))
	}

	for ending := values.Failed; ending <= values.Cancelled; ending++ {
		failures = append(failures, values.Interrupted(ending))
	}

	for _, failure := range failures {
		if wire.Ended(wire.Finished(failure)) != failure {
			t.Error(failure)
		}

		id, found := wire.ID(wire.Identified("a", failure))

		if found != failure || failure.Failed != (id == "") {
			t.Error(id, failure)
		}
	}
}

func Test_a_failure_is_described_and_recognised_by_its_own_reason_only(t *testing.T) {
	missing := wire.Rejected(types.ReasonMissing)
	unknown := wire.Interrupted(types.OutcomeUnknown)

	if wire.Described(missing) != "refused MISSING" || wire.Described(unknown) != "interrupted UNKNOWN" {
		t.Error(wire.Described(missing), wire.Described(unknown))
	}

	if !wire.RefusedAs(missing, types.ReasonMissing) || wire.RefusedAs(missing, types.ReasonInvalid) {
		t.Error("a rejection is recognised by another reason")
	}

	if wire.RefusedAs(nil, types.ReasonInvalid) || wire.RefusedAs(unknown, types.ReasonDenied) {
		t.Error("something else is recognised as a rejection")
	}
}

func Test_an_answer_carries_its_value_or_its_failure(t *testing.T) {
	answered, failure := wire.Take(wire.Answer[wire.Blob](cm.ToList([]byte("a")), nil))

	if failure != nil || string(answered.Slice()) != "a" {
		t.Error(failure, answered)
	}

	refused, failure := wire.Take(
		wire.Answer[wire.Blob](cm.ToList([]byte("a")), wire.Rejected(types.ReasonBusy)),
	)

	if !wire.RefusedAs(failure, types.ReasonBusy) || refused.Len() != 0 {
		t.Error(failure, refused)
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
		deadline, failure := values.Deadline(given.tick, given.interval)
		test.Expect(t, failure, given.want)

		if !failure.Failed && deadline != given.tick+given.interval {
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
		_, failure := input.JSON[values.Contract]([]byte(source), "required")
		test.Expect(t, failure, want)
	}

	_, failure := input.JSON[map[string][]byte]([]byte("null"), "required")
	test.Expect(t, failure, "INVALID")

	_, failure = input.JSON[map[string][]byte]([]byte("{}"), "required")
	test.Expect(t, failure, "ok")
}
