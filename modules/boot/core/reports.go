package core

import (
	"errors"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

const refusalLimit = 16

type reports struct {
	unrecorded []string
	refusals   int
}

func (reports *reports) add(detail string) {
	reports.unrecorded = append(reports.unrecorded, detail)
}

func (reports *reports) next() (detail string, waiting bool) {
	if len(reports.unrecorded) == 0 {
		return "", false
	}

	return reports.unrecorded[0], true
}

func (reports *reports) removeFirst() {
	reports.unrecorded = reports.unrecorded[1:]
	reports.refusals = 0
}

func (reports *reports) keepAfterRefusal() {
	reports.refusals++

	if reports.refusals == refusalLimit {
		reports.unrecorded = nil
		reports.refusals = 0
	}
}

func (live *epoch) collectReports() {
	for _, ended := range live.loader.TakeReports() {
		if slices.Contains(ended.Exports, live.journal) {
			continue
		}

		if ended.Faulted {
			live.reports.add(ended.Module + " faulted and was stopped")
		} else {
			live.reports.add(ended.Module + " was stopped before it ended")
		}
	}
}

func (live *epoch) recordReports() {
	for {
		detail, waiting := live.reports.next()

		if !waiting {
			return
		}

		err := live.record("program", detail)

		if hadNoEffect(err) {
			live.reports.keepAfterRefusal()

			return
		}

		live.reports.removeFirst()

		if err != nil {
			return
		}
	}
}

func hadNoEffect(err error) bool {
	_, refused := errors.AsType[values.Reason](err)

	return refused && !errors.Is(err, values.Missing) || errors.Is(err, values.Cancelled)
}

func (live *epoch) record(category, detail string) error {
	entry := struct {
		Category string `json:"category"`
		Detail   string `json:"detail"`
	}{category, detail}

	_, err := live.call(live.journal, "Record", values.Encode(entry))

	return err
}
