package core

import "github.com/topsinoty/topsi-lib/go/values"

func (live *epoch) advance(budget uint64) (ready bool, err error) {
	_, _ = live.call(live.supervisor, "Investigate", noInput)

	live.recordReports()

	return live.run(budget)
}

func (live *epoch) run(budget uint64) (ready bool, err error) {
	now, err := live.system.Now()

	if err != nil {
		return false, err
	}

	deadline := values.Saturating(now, budget)

	for {
		working, err := live.system.Run(budget)

		if err != nil {
			return false, err
		}

		if now, err = live.system.Now(); err != nil {
			return false, err
		}

		served, err := live.loader.ServeRequests(now)

		if err != nil {
			return false, err
		}

		moved, err := live.loader.ApplyProcessChanges(now)

		live.collectReports()

		if err != nil || !working && !served && !moved {
			return false, err
		}

		if now >= deadline {
			return true, nil
		}
	}
}
