package loader

import "github.com/topsinoty/topsi-lib/go/values"

type Report struct {
	Module  string
	Exports []values.Contract
	Faulted bool
}

type reports struct {
	untaken []Report
}

func (reports *reports) add(ended *process, wasCutShort bool) {
	end, _ := endOf(ended.kernel, ended.id)
	faulted := end.End == Faulted

	if !faulted && !wasCutShort {
		return
	}

	reports.untaken = append(reports.untaken, Report{
		Module:  ended.module,
		Exports: ended.exports,
		Faulted: faulted,
	})
}

func (reports *reports) take() []Report {
	taken := reports.untaken
	reports.untaken = nil

	return taken
}
